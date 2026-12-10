// Профили автомобилей и база блоков. Источник каждого значения запоминается: вручную, скан по OBD, ADB или симулятор.
import type { VehicleIdentity } from "./compat";
import type { VehicleScan } from "./scanner";
import { decodeVinOffline, resolveModelYear } from "./vin";

export type EcuSource = "manual" | "scan" | "adb" | "simulated";
export const SOURCE_LABEL: Record<EcuSource, string> = { manual: "вручную", scan: "прочитано из блока", adb: "прочитано с магнитолы", simulated: "SIMULATED" };

export type EcuRecord = {
  /** Тип блока: «Двигатель», «Коробка передач», «Мультимедиа»… */
  type: string;
  address?: string;
  hardwareNumber?: string;
  softwareNumber?: string;
  firmwareVersion?: string;
  packageId?: string;
  source: EcuSource;
};

export type VehicleProfile = {
  id: string;
  vin?: string;
  brand?: string;
  model?: string;
  year?: number;
  market?: string;
  trim?: string;
  engine?: string;
  transmission?: string;
  headUnit?: string;
  ecus: EcuRecord[];
  /** Профиль целиком из демонстрационных данных. */
  simulated?: boolean;
  updatedAt: number;
};

export const HEAD_UNIT_TYPE = "Мультимедиа";

const key = (e: EcuRecord) => `${e.type}|${e.address ?? ""}`.toLowerCase();

/** Добавляет прочитанные блоки: пустое прочитанное значение не стирает то, что вы ввели вручную. */
export function mergeEcus(old: EcuRecord[], fresh: EcuRecord[]): EcuRecord[] {
  const out = [...old];
  for (const f of fresh) {
    const i = out.findIndex((e) => key(e) === key(f));
    if (i < 0) out.push(f);
    else out[i] = { ...out[i], ...(Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined && v !== "")) as EcuRecord) };
  }
  return out;
}

export function profileFromScan(scan: VehicleScan, existing?: VehicleProfile): VehicleProfile {
  const simulated = scan.simulated === true;
  const source: EcuSource = simulated ? "simulated" : "scan";
  const info = scan.vin ? decodeVinOffline(scan.vin) : undefined;
  const online = scan.vinOnline;
  const ecus: EcuRecord[] = scan.ecus.map((e) => ({
    type: e.name,
    address: e.txId,
    hardwareNumber: e.ident.hardwareNumber ?? e.ident.supplierHardwareNumber,
    softwareNumber: e.ident.softwareNumber ?? e.ident.supplierSoftwareNumber,
    firmwareVersion: e.ident.softwareVersion ?? e.ident.supplierSoftwareVersion,
    source,
  }));
  return {
    ...existing,
    id: existing?.id ?? `p-${scan.vin ?? scan.scannedAt}`,
    vin: scan.vin ?? existing?.vin,
    brand: existing?.brand || online?.make || info?.make,
    model: existing?.model || online?.model,
    year: existing?.year || resolveModelYear(info, online),
    trim: existing?.trim || online?.trim,
    engine: existing?.engine || online?.engine || (online?.displacementL ? `${online.displacementL} л` : undefined),
    transmission: existing?.transmission || online?.transmission,
    ecus: mergeEcus(existing?.ecus ?? [], ecus),
    simulated: simulated || undefined,
    updatedAt: Date.now(),
  };
}

/** Блок «мультимедиа» по свойствам Android: устройство — это железо, номер сборки — ПО. */
export function headUnitEcu(props: Record<string, string>): EcuRecord {
  return {
    type: HEAD_UNIT_TYPE,
    hardwareNumber: props["ro.product.device"],
    softwareNumber: props["ro.build.display.id"] || props["ro.build.id"],
    firmwareVersion: props["ro.build.version.incremental"],
    source: "adb",
  };
}

export function identityOf(p: VehicleProfile, ecu: EcuRecord): VehicleIdentity {
  return {
    brand: p.brand,
    model: p.model,
    year: p.year,
    market: p.market,
    ecuType: ecu.type,
    hardwareNumber: ecu.hardwareNumber,
    softwareNumber: ecu.softwareNumber,
    firmwareVersion: ecu.firmwareVersion,
    packageId: ecu.packageId,
    simulated: p.simulated || ecu.source === "simulated",
  };
}

/** База блоков: все блоки всех профилей. */
export function ecuDatabase(profiles: VehicleProfile[]): (EcuRecord & { car: string; profileId: string })[] {
  return profiles.flatMap((p) => p.ecus.map((e) => ({ ...e, profileId: p.id, car: profileTitle(p) })));
}

export function profileTitle(p: VehicleProfile): string {
  const name = [p.brand, p.model, p.year ? `(${p.year})` : ""].filter(Boolean).join(" ") || p.vin || "Автомобиль без названия";
  return p.simulated ? `${name} · SIMULATED` : name;
}

export function sanitizeProfiles(raw: unknown): VehicleProfile[] {
  if (!Array.isArray(raw)) return [];
  const text = (v: unknown, n = 80) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : undefined);
  return raw
    .filter((p): p is Record<string, unknown> => !!p && typeof p === "object" && typeof (p as { id?: unknown }).id === "string")
    .map((p) => ({
      id: p.id as string,
      vin: text(p.vin, 17),
      brand: text(p.brand),
      model: text(p.model),
      year: typeof p.year === "number" && p.year > 1980 && p.year < 2100 ? p.year : undefined,
      market: text(p.market),
      trim: text(p.trim),
      engine: text(p.engine),
      transmission: text(p.transmission),
      headUnit: text(p.headUnit),
      ecus: (Array.isArray(p.ecus) ? p.ecus : [])
        .filter((e): e is Record<string, unknown> => !!e && typeof e === "object" && typeof (e as { type?: unknown }).type === "string")
        .map((e) => ({
          type: String(e.type).slice(0, 80),
          address: text(e.address, 20),
          hardwareNumber: text(e.hardwareNumber),
          softwareNumber: text(e.softwareNumber, 120),
          firmwareVersion: text(e.firmwareVersion, 120),
          packageId: text(e.packageId),
          source: (["manual", "scan", "adb", "simulated"].includes(e.source as string) ? e.source : "manual") as EcuSource,
        })),
      simulated: p.simulated === true || undefined,
      updatedAt: typeof p.updatedAt === "number" ? p.updatedAt : 0,
    }));
}
