// Определение семейства прошивки магнитолы по свойствам системы и разбор того, что в ней можно улучшить.
// Всё считается из данных, снятых с самой магнитолы (getprop + список пакетов): ничего не угадывается по названию машины.

export type FamilyId = "ac8x_demo" | "cbihu12" | "spm8666p1" | "spm8666p2" | "unknown";

export type Family = {
  id: FamilyId;
  title: string;
  /** Для каких машин встречается (по данным разобранных прошивок). */
  cars: string;
  /** Папка с нашей готовой сборкой в «13 Изменённые (наши)», если она есть. */
  buildFolder: string | null;
  /** Что именно мы можем менять в этой прошивке. */
  canChange: string;
};

const FAMILIES: Record<Exclude<FamilyId, "unknown">, Family> = {
  ac8x_demo: {
    id: "ac8x_demo",
    title: "GAC GS8 II, дамп V3.1 (Autochips AC8015)",
    cars: "GAC GS8 II",
    buildFolder: "GAC GS8 II",
    canChange: "Тексты приложений ZH*, язык и время, добавленные приложения.",
  },
  cbihu12: {
    id: "cbihu12",
    title: "GAC GS8 II, OTA 2024-11 (CBIHU12)",
    cars: "GAC GS8 II",
    buildFolder: "GAC GS8 II",
    canChange: "Язык и время (build.prop), добавленные приложения. Приложения производителя подписаны закрытыми ключами и не правятся.",
  },
  spm8666p1: {
    id: "spm8666p1",
    title: "Changan CS55 Plus (MediaTek, A/B)",
    cars: "Changan CS55 Plus",
    buildFolder: "Changan CS55 Plus",
    canChange: "Язык и время (build.prop), добавленные приложения; контрольное дерево dm-verity пересчитывается.",
  },
  spm8666p2: {
    id: "spm8666p2",
    title: "Changan Hunter Plus (MediaTek, A/B)",
    cars: "Changan Hunter Plus",
    buildFolder: "Changan Hunter Plus",
    canChange: "Язык и время (build.prop), добавленные приложения; контрольное дерево dm-verity пересчитывается.",
  },
};

const UNKNOWN: Family = {
  id: "unknown",
  title: "Неизвестная прошивка",
  cars: "не определено",
  buildFolder: null,
  canChange: "Готовой сборки нет: сначала снимается копия, по ней строится новая.",
};

/** Определение по ro.product.device (с запасными полями). */
export function identifyFamily(props: Record<string, string>): Family {
  const dev = (props["ro.product.device"] || props["ro.product.system.device"] || props["ro.product.vendor.device"] || "").trim().toLowerCase();
  if (dev === "ac8x_demo") return FAMILIES.ac8x_demo;
  if (dev === "cbihu12") return FAMILIES.cbihu12;
  if (dev === "spm8666p1_64_car") return FAMILIES.spm8666p1;
  if (dev === "spm8666p2_64_car") return FAMILIES.spm8666p2;
  return UNKNOWN;
}

export type Finding = { id: string; level: "fix" | "add" | "info" | "warn"; text: string };

const has = (pk: string[], re: RegExp) => pk.some((p) => re.test(p));

/** Что можно улучшить в этой магнитоле. Только по тому, что реально видно в её свойствах и пакетах. */
export function analyzeCar(props: Record<string, string>, packages: string[], opts: { root: boolean }): Finding[] {
  const out: Finding[] = [];
  const lang = (props["persist.sys.locale"] || (props["persist.sys.language"] ? `${props["persist.sys.language"]}-${props["persist.sys.country"] || ""}` : "") || props["ro.product.locale"] || "").trim();
  if (!lang) out.push({ id: "lang-unknown", level: "info", text: "Язык системы по свойствам не определён." });
  else if (!/^ru/i.test(lang)) out.push({ id: "lang", level: "fix", text: `Язык системы по умолчанию «${lang}», нужен русский.` });
  const tz = (props["persist.sys.timezone"] || "").trim();
  if (!tz) out.push({ id: "tz-unknown", level: "info", text: "Часовой пояс в свойствах не задан." });
  else if (!/^Asia\/(Aqtobe|Almaty|Qostanay|Aqtau|Atyrau|Oral|Qyzylorda)$/.test(tz)) out.push({ id: "tz", level: "fix", text: `Часовой пояс «${tz}», для Казахстана нужен UTC+5.` });
  if (!has(packages, /^ru\.vk\.store$/)) out.push({ id: "rustore", level: "add", text: "Нет RuStore: из него ставятся Яндекс Навигатор, Яндекс Музыка, 2ГИС." });
  if (!has(packages, /^org\.schabi\.newpipe$/)) out.push({ id: "newpipe", level: "add", text: "Нет NewPipe: видео с YouTube." });
  if (!has(packages, /^net\.osmand/)) out.push({ id: "osmand", level: "add", text: "Нет офлайн-карты: OsmAnd с картой Казахстана ставится из приложения." });
  if (!has(packages, /^com\.google\.android\.gms$/)) out.push({ id: "gms", level: "info", text: "Нет Google Play Services: приложения Google не заработают, это нормально для китайской прошивки." });
  const verity = props["ro.boot.veritymode"] || props["ro.boot.verifiedbootstate"] || "";
  if (verity) out.push({ id: "verity", level: "info", text: `Защита загрузки: ${verity}. В нашей сборке контрольное дерево пересчитывается.` });
  if (!opts.root) out.push({ id: "noroot", level: "warn", text: "Нет root: полный образ системы снять нельзя, снимаются только свойства и список приложений." });
  return out;
}

/** Безопасное имя папки для семейства/устройства. */
export function safeName(s: string): string {
  return String(s || "unknown").replace(/[^\w\-.]+/g, "_").replace(/^\.+/, "").slice(0, 48) || "unknown";
}
