// Установка собранной из копии прошивки в неактивный слот и переключение «на новую» / «вернуть старую».
// Старая прошивка остаётся в своём слоте нетронутой: откат это переключение обратно.
const fs = require("node:fs");
const path = require("node:path");
const rootTools = require("./roottools.cjs");
const ours = require("./ours.cjs");

/** Разделы, которые идут в комплекте с новой системой. Порядок записи: system последним. */
const PARTS = ["boot", "kernel", "dtb", "dtbo", "vendor", "system"];

const shell = (adb, serial, cmd, t = 20000) => adb(["-s", serial, "shell", cmd], t);
const readJson = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, "utf8"));
  } catch {
    return null;
  }
};

async function currentSlot(adb, serial) {
  const r = await shell(adb, serial, "bootctl get-current-slot");
  const t = String(r.out).trim();
  return /^[01]$/.test(t) ? Number(t) : null;
}

/** Все проверки до записи. Ничего не меняет. */
async function precheck(adb, serial, dir, opts = {}) {
  const info = readJson(path.join(dir, "СБОРКА.json"));
  if (!info) return { ok: false, error: "Это не сборка из копии машины (нет СБОРКА.json)" };
  const probe = await rootTools.probe(adb, serial, opts);
  if (!probe.ok) return probe;
  if (!probe.root) return { ok: false, error: "Нет root: записать прошивку нельзя" };
  if (!probe.ab || !probe.otherSlot) return { ok: false, error: "У магнитолы нет двух слотов (A/B): без них нельзя гарантировать откат, запись отменена" };
  const props = rootTools.parseProps((await shell(adb, serial, "getprop")).out);
  const device = String(props["ro.product.device"] || "").toLowerCase();
  if (device !== info.device) return { ok: false, error: `Сборка сделана для «${info.device}», а подключена «${device || "?"}»: запись отменена` };
  if (info.serialno && props["ro.serialno"] && info.serialno !== props["ro.serialno"]) return { ok: false, error: "Сборка сделана из копии другой машины (не совпал серийный номер): запись отменена" };
  if (info.build && probe.build && info.build !== probe.build) return { ok: false, error: `Прошивка на машине изменилась после копии (${info.build} → ${probe.build}). Снимите копию и соберите заново` };
  const cur = await currentSlot(adb, serial);
  if (cur === null) return { ok: false, error: "Команда bootctl недоступна: переключить слот и откатиться будет нельзя, запись отменена" };
  const parts = PARTS.filter((p) => info.images[p]);
  if (!parts.includes("system")) return { ok: false, error: "В сборке нет образа system" };
  for (const p of parts) if (!probe.partitions.includes(p + probe.otherSlot)) return { ok: false, error: `На магнитоле нет раздела ${p}${probe.otherSlot}` };
  return { ok: true, info, parts, probe, serialno: props["ro.serialno"] || "", currentSlot: cur };
}

/** Записать сборку в неактивный слот. Слот НЕ переключается. */
async function install(adb, serial, dir, { confirm = false, onStep = () => {}, pause } = {}) {
  if (!confirm) return { ok: false, error: "Нужно подтверждение" };
  onStep("Проверяю, подходит ли сборка этой машине");
  const pre = await precheck(adb, serial, dir, pause ? { pause } : {});
  if (!pre.ok) return pre;
  onStep("Сверяю контрольные суммы сборки на компьютере");
  const sums = ours.parseSums(fs.readFileSync(path.join(dir, "SHA256SUMS.txt"), "utf8"));
  for (const p of pre.parts) {
    const f = path.join(dir, pre.info.images[p]);
    if (!fs.existsSync(f) || (await rootTools.sha256Local(f)) !== sums[pre.info.images[p]]) return { ok: false, error: `Файл ${pre.info.images[p]} изменился после сборки: запись отменена` };
  }
  const written = [];
  for (const p of pre.parts) {
    onStep(`Записываю ${p} (${written.length + 1} из ${pre.parts.length})`);
    const r = await rootTools.flashInactiveSlot(adb, serial, { image: path.join(dir, pre.info.images[p]), base: p, confirm: true, onStep: (t) => onStep(`${p}: ${t}`), pause });
    if (!r.ok) return { ok: false, error: `${p}: ${r.error}. Слот не переключён, старая система работает как прежде.`, written };
    written.push(r.written);
  }
  const record = { at: new Date().toISOString(), serialno: pre.serialno, device: pre.info.device, oldSlot: pre.currentSlot, newSlot: pre.currentSlot === 0 ? 1 : 0, written };
  fs.writeFileSync(path.join(dir, "УСТАНОВКА.json"), JSON.stringify(record, null, 2), "utf8");
  return { ok: true, written };
}

/** Переключить на новую («new») или вернуть старую («old») прошивку и перезагрузить. */
async function switchTo(adb, serial, dir, which, opts = {}) {
  const rec = readJson(path.join(dir, "УСТАНОВКА.json"));
  if (!rec) return { ok: false, error: "Эта сборка ещё не записана в машину" };
  const props = rootTools.parseProps((await shell(adb, serial, "getprop")).out);
  if (String(props["ro.product.device"] || "").toLowerCase() !== rec.device || (rec.serialno && props["ro.serialno"] && rec.serialno !== props["ro.serialno"])) return { ok: false, error: "Подключена другая машина: переключение отменено" };
  const index = which === "old" ? rec.oldSlot : rec.newSlot;
  const r = await rootTools.setActiveSlot(adb, serial, index, opts);
  if (!r.ok) return r;
  await adb(["-s", serial, "reboot"], 30000);
  return { ok: true, slot: index };
}

module.exports = { PARTS, precheck, install, switchTo };
