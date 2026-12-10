// Строгая проверка совместимости прошивки с конкретным блоком. Совпадения названия модели всегда недостаточно:
// без номера железа или номера ПО блока ответ — «Не хватает данных», а не «подходит».

export type CompatStatus = "verified" | "potential" | "incompatible" | "insufficient" | "not_verified";

export const COMPAT_META: Record<CompatStatus, { label: string; english: string; tone: "good" | "warn" | "bad" | "muted" | "accent" }> = {
  verified: { label: "Проверено: подходит", english: "Verified Compatible", tone: "good" },
  potential: { label: "Возможно подходит", english: "Potentially Compatible", tone: "warn" },
  incompatible: { label: "Не подходит", english: "Incompatible", tone: "bad" },
  insufficient: { label: "Не хватает данных", english: "Insufficient Data", tone: "muted" },
  not_verified: { label: "Не подтверждено", english: "Not Verified", tone: "accent" },
};

/** Что известно о блоке в машине. */
export type VehicleIdentity = {
  brand?: string;
  model?: string;
  year?: number;
  market?: string;
  ecuType?: string;
  hardwareNumber?: string;
  softwareNumber?: string;
  firmwareVersion?: string;
  packageId?: string;
  simulated?: boolean;
};

/** Для чего сделана прошивка. Пустое поле означает «в пакете это не указано». */
export type FirmwareTarget = {
  brand?: string;
  models?: string[];
  yearFrom?: number;
  yearTo?: number;
  markets?: string[];
  ecuType?: string;
  hardwareNumbers?: string[];
  softwareNumbers?: string[];
  /** Версии, поверх которых пакет разрешено ставить. */
  fromVersions?: string[];
  /** Идентификаторы пакета, которые должен сообщать блок. */
  packageIds?: string[];
};

/** Успешная установка этой прошивки на блок с такими номерами, подтверждённая вами. */
export type Confirmation = { hardwareNumber: string; softwareNumber: string; at: number };

export type FieldKey = "brand" | "model" | "year" | "market" | "ecuType" | "hardwareNumber" | "softwareNumber" | "firmwareVersion" | "packageId";
export type CheckResult = "match" | "mismatch" | "unknown_vehicle" | "unknown_package";
export type CompatCheck = { field: FieldKey; label: string; vehicle: string; required: string; result: CheckResult };
export type CompatReport = { status: CompatStatus; summary: string; checks: CompatCheck[] };

export const FIELD_LABEL: Record<FieldKey, string> = {
  brand: "Марка",
  model: "Модель",
  year: "Год выпуска",
  market: "Рынок",
  ecuType: "Тип блока",
  hardwareNumber: "Номер железа блока",
  softwareNumber: "Номер ПО блока",
  firmwareVersion: "Версия прошивки",
  packageId: "Package ID",
};

/** Номера и названия сравниваются без пробелов, дефисов и регистра, но только целиком: «GS8» и «GS8 II» — разное. */
export const norm = (s: string | undefined) => (s ?? "").toLowerCase().replace(/[\s\-_.]+/g, "");

export function evaluate(vehicle: VehicleIdentity, target: FirmwareTarget, opts: { confirmations?: Confirmation[]; integrityFailed?: boolean } = {}): CompatReport {
  const list = (field: FieldKey, value: string | undefined, allowed: string[] | undefined): CompatCheck => {
    const wanted = (allowed ?? []).filter((x) => norm(x));
    const result: CheckResult = !wanted.length ? "unknown_package" : !norm(value) ? "unknown_vehicle" : wanted.some((x) => norm(x) === norm(value)) ? "match" : "mismatch";
    return { field, label: FIELD_LABEL[field], vehicle: value?.trim() || "не указано", required: wanted.join(", ") || "в пакете не указано", result };
  };
  const years = target.yearFrom || target.yearTo ? `${target.yearFrom ?? "…"}–${target.yearTo ?? "…"}` : "";
  const yearCheck: CompatCheck = {
    field: "year",
    label: FIELD_LABEL.year,
    vehicle: vehicle.year ? String(vehicle.year) : "не указано",
    required: years || "в пакете не указано",
    result: !years ? "unknown_package" : !vehicle.year ? "unknown_vehicle" : (target.yearFrom && vehicle.year < target.yearFrom) || (target.yearTo && vehicle.year > target.yearTo) ? "mismatch" : "match",
  };
  const checks: CompatCheck[] = [
    list("brand", vehicle.brand, target.brand ? [target.brand] : []),
    list("model", vehicle.model, target.models),
    yearCheck,
    list("market", vehicle.market, target.markets),
    list("ecuType", vehicle.ecuType, target.ecuType ? [target.ecuType] : []),
    list("hardwareNumber", vehicle.hardwareNumber, target.hardwareNumbers),
    list("softwareNumber", vehicle.softwareNumber, target.softwareNumbers),
    list("firmwareVersion", vehicle.firmwareVersion, target.fromVersions),
    list("packageId", vehicle.packageId, target.packageIds),
  ];
  const report = (status: CompatStatus, summary: string): CompatReport => ({ status, summary, checks });

  if (opts.integrityFailed) return report("incompatible", "Файл повреждён или изменён после добавления: устанавливать его нельзя.");
  const bad = checks.filter((c) => c.result === "mismatch");
  if (bad.length) return report("incompatible", `Не совпадает: ${bad.map((c) => c.label.toLowerCase()).join(", ")}.`);

  const is = (field: FieldKey) => checks.find((c) => c.field === field)!.result === "match";
  if (!is("hardwareNumber") && !is("softwareNumber"))
    return report("insufficient", "Не сверены ни номер железа, ни номер ПО блока. Совпадения марки и модели для прошивки недостаточно.");

  const core: FieldKey[] = ["brand", "model", "year", "ecuType", "hardwareNumber", "softwareNumber"];
  const missing = core.filter((f) => !is(f));
  if (missing.length) return report("potential", `Противоречий нет, но не сверено: ${missing.map((f) => FIELD_LABEL[f].toLowerCase()).join(", ")}.`);

  if (vehicle.simulated) return report("not_verified", "SIMULATED: данные машины тестовые, настоящую совместимость они не подтверждают.");
  const confirmed = (opts.confirmations ?? []).some((c) => norm(c.hardwareNumber) === norm(vehicle.hardwareNumber) && norm(c.softwareNumber) === norm(vehicle.softwareNumber));
  return confirmed
    ? report("verified", "Все ключевые поля совпали, и вы подтверждали успешную установку на блок с такими номерами.")
    : report("not_verified", "Все ключевые поля совпали по описанию пакета, но на таком блоке установка ещё не подтверждена.");
}

/** Текст отчёта для сохранения в файл. */
export function reportText(title: string, vehicle: VehicleIdentity, r: CompatReport, at = new Date()): string {
  const mark = { match: "совпадает", mismatch: "НЕ СОВПАДАЕТ", unknown_vehicle: "не указано у машины", unknown_package: "не указано в пакете" };
  return [
    "AutoFlash: отчёт о совместимости",
    at.toLocaleString("ru-RU"),
    vehicle.simulated ? "SIMULATED: данные машины тестовые" : "",
    `Прошивка: ${title}`,
    `Итог: ${COMPAT_META[r.status].label} (${COMPAT_META[r.status].english})`,
    r.summary,
    "",
    ...r.checks.map((c) => `${c.label}: машина «${c.vehicle}», пакет «${c.required}» — ${mark[c.result]}`),
  ].join("\r\n");
}
