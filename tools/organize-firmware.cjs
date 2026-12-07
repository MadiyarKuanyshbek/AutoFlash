// Раскладывает скачанные прошивки GAC и Changan по папкам «Марка \ Модель» с понятными названиями и оглавлением.
// Оригиналы в «3 Проверка (карантин)» не трогаются: в новой папке лежат жёсткие ссылки (места на диске не занимают).
// Повторный запуск пересобирает папку заново, ничего не теряя.
//   node tools/organize-firmware.cjs
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const root = path.join(os.homedir(), "Documents", "AutoFlash");
const out = path.join(root, "11 Прошивки по машинам");
const state = JSON.parse(fs.readFileSync(path.join(process.env.APPDATA, "AutoFlash", "discovery.json"), "utf8"));

// Что за файл — по SHA-256 (разобрано по содержимому архивов). Всё, чего нет в таблице, получает название из каталога.
const KNOWN = {
  b3fc141131: { model: "CS55 Plus", year: "2023", kind: "Обновление ГУ и MCU", ver: "v5.7 (ГУ SWC.203 от 2023-11-15, MCU C.5.7H)", platform: "штатное ГУ, MediaTek MT6771, Android 9", note: "Внутри HuOs\\update.zip и HuMcu\\McuAppUpdate.img; MD5 по md5.txt совпал." },
  "09cef679e6": { model: "CS55 Plus", year: "2024", kind: "Обновление ГУ и MCU", ver: "v5.9 (ГУ SWC.203O.000018 от 2024-03-27, MCU C.5.9H)", platform: "штатное ГУ, MediaTek MT6771, Android 9", note: "Внутри HuOs\\update.zip и HuMcu\\McuAppUpdate.img; MD5 по md5.txt совпал." },
  "4128c4ef87": { model: "CS55 Plus", year: "2023", kind: "Резервная копия системы", ver: "папка /system (5459 файлов)", platform: "штатное ГУ, MediaTek MT6771", note: "Вернуть заводские приложения и файлы системы (AutoNavi, WebView, iFlytek)." },
  a30899b218: { model: "UNI-Z, UNI-V, CS55 Plus, CS75 Pro, CS75 Plus", year: "", kind: "Русификация", ver: "ChanganModRU 2.2", platform: "штатное ГУ", note: "Приложения (Яндекс Навигатор, ВК, YouTube, RuStore), русская речь iFlytek. Содержит Windows-файлы (ChanganModRU.exe, USBDeview.exe): запускать только на отдельном компьютере." },
  b8cd4136ec: { model: "CS35 Plus (1G)", year: "2022", kind: "Прошивка нештатной магнитолы", ver: "TOPPAL UI17423, экран 1280x720, 2022-02-04", platform: "FYT/Lsec, Unisoc, Android 10", note: "НЕ заводская Changan: для Android-магнитол TOPPAL/FYT, установленных вместо штатной." },
  "4dcd3e21ba": { model: "CS35 Plus (1G)", year: "2022", kind: "Прошивка нештатной магнитолы", ver: "Tomiko UI17423, экраны 600p и 720p, 2022-07-07", platform: "FYT/Lsec, Unisoc, Android 10", note: "НЕ заводская Changan. В config.txt уже язык ru, Москва, Яндекс Навигатор по умолчанию." },
  "0f8fbc7fa3": { model: "GS8 II", year: "2024", kind: "Обновление ГУ", ver: "2024-11-21, CarPlay, комплектация GL (сборка a60_a)", platform: "штатное ГУ, AC8x, устройство CBIHU12, Android 9", note: "Блочное обновление (system/vendor .new.dat.br + образы разделов)." },
  dc76b7e93d: { model: "GS8 II", year: "2024", kind: "Обновление ГУ", ver: "2024-11-21, CarPlay, кроме комплектации GL (сборка a60_b)", platform: "штатное ГУ, AC8x, устройство CBIHU12, Android 9", note: "Блочное обновление (system/vendor .new.dat.br + образы разделов)." },
  "309de952a9": { model: "GS8 II", year: "2024", kind: "Обновление ГУ (OTA A-B)", ver: "2024-09-02, Autochips AC8015 (test-keys)", platform: "штатное ГУ, Autochips AC8015, Android 9", note: "Подписан тестовыми ключами, не заводская подпись. payload.bin: SHA-256 совпал." },
  "5fdc19b5c1": { model: "GS8 II", year: "2024", kind: "Прошивка ГУ (OTA A-B)", ver: "2023-12-06, GS8 2024 модельного года (Luote A60)", platform: "штатное ГУ, Autochips AC8015", note: "Внутри Upgrade_Luote\\update.zip; payload.bin: SHA-256 совпал." },
  da93ed36de: { model: "Hunter Plus", year: "2024", kind: "Обновление ГУ и MCU (OTA A-B)", ver: "прошивка №130 (CA.22.01.MH.00130.R02 от 2024-06-06), с русификацией", platform: "штатное ГУ Changan, A/B", note: "payload.bin: SHA-256 и размер совпали с payload_properties.txt; MCU mcu.bin: MD5 совпал. Дилерская сборка. Сервисные коды ГУ: 999999 / 000000 / 147753." },
  "752a19c898": { model: "CS35 Plus", year: "2019-2020", kind: "Обновление ГУ и MCU", ver: "OS_S111HW-3.0_V1.01-20191217 (2020-02-18)", platform: "штатное ГУ, Freescale i.MX6, Android 4.4", note: "Заводской FotaUpgrade (OS, MCU, for_product). MD5 внутреннего update.zip совпал, архив целый." },
  "4081a81c02": { model: "CS35 Plus", year: "2019-2020", kind: "Обновление ГУ и MCU", ver: "OS_S111HW-3.0_V1.01-20191203", platform: "штатное ГУ, Freescale i.MX6, Android 4.4", note: "Заводской FotaUpgrade. MD5 внутреннего update.zip совпал." },
  "05c3f05549": { model: "CS35 Plus", year: "2020", kind: "Обновление ГУ и MCU (Beta)", ver: "OS_S111HW-3.0_V1.01-20201014 (2020-10-27), исправлен сбой часов", platform: "штатное ГУ, Freescale i.MX6, Android 4.4", note: "Самая новая из найденных для CS35 Plus 1G. MD5 внутреннего update.zip совпал." },
  ee508d5fbf: { model: "CS35 Plus", year: "2019", kind: "Обновление ГУ, MCU, голос iFlytek, TBOX", ver: "OS_S111-3.0_TX_V1.03-190823, MCU S111_200_20190816", platform: "штатное ГУ, Freescale i.MX6", note: "Полный комплект с SoundData и TBOX. MD5 внутреннего update.zip совпал." },
  "2f9b75162a": { model: "CS35 Plus", year: "2019", kind: "Обновление ГУ, MCU и голос iFlytek", ver: "OS_S111-3.0_GD_V1.01-190823", platform: "штатное ГУ, Freescale i.MX6", note: "Вариант GD. MD5 внутреннего update.zip совпал." },
  "6c5bacd1f5": { model: "CS75 FL", year: "2019", kind: "Обновление ГУ, MCU, голос, TBOX", ver: "IncallUpgrade V1.3.6-20190911, MCU V1.0.0-20190823", platform: "штатное ГУ Changan", note: "MD5 update.zip и McuAppUpdate.img совпали с md5.txt." },
  a7c744c13c: { model: "GS8 II", year: "2024", kind: "Дамп раздела backup", ver: "V3.1 от 2024-08-31", platform: "штатное ГУ AC8015", note: "Часть полного дампа разделов (4PDA)." },
  "1990588295": { model: "GS8 II", year: "2024", kind: "Дамп раздела system_a (ext4)", ver: "V3.1 от 2024-08-31, сборка full_ac8x_demo userdebug 2024-09-02", platform: "штатное ГУ AC8015, Android 9", note: "Читается как ext4. Сборка userdebug/test-keys: вероятно, доступен adb root." },
  "31e790d691": { model: "GS8 II", year: "2024", kind: "Дамп раздела system_b (ext4)", ver: "V3.1 от 2024-08-31", platform: "штатное ГУ AC8015, Android 9", note: "Второй слот A/B." },
  "6f9c903fbe": { model: "GS8 II", year: "2024", kind: "Дамп раздела vendor_a", ver: "V3.1 от 2024-08-31", platform: "штатное ГУ AC8015", note: "Часть полного дампа." },
  "71a5890048": { model: "GS8 II", year: "2024", kind: "Дамп раздела vendor_b", ver: "V3.1 от 2024-08-31", platform: "штатное ГУ AC8015", note: "Второй слот A/B." },
  "0c28e522cc": { model: "GS8 II", year: "2024", kind: "Прошивка приборной панели (ICM)", ver: "DIC803A_S.002_V0.00.61 от 2024-02-22", platform: "приборная панель GS8", note: "Файл .iso на деле gzip-архив одного образа 422 МБ. SHA-256 совпал с Яндекс.Диском, антивирус чисто. Не ГУ, а приборка." },
  "21bb8016d3": { model: "GS8 II", year: "2024", kind: "Прошивка ГУ (OTA A-B)", ver: "2023-12-24 (Luote A60)", platform: "штатное ГУ, Autochips AC8015", note: "Внутри Upgrade_Luote\\update.zip; payload.bin: SHA-256 совпал." },
};

const clean = (s) => String(s).replace(/[<>:"/\\|?*\x00-\x1f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;

const recs = Object.values(state.results).filter((r) => r.downloaded && r.storedPath && fs.existsSync(r.storedPath) && /^(GAC|Changan)$/i.test(r.brand));
const seen = new Map(); // sha -> первая запись (дубликаты записей не плодим)
const rows = [];
const unknown = [];
for (const r of recs) {
  if (seen.has(r.sha256)) continue;
  seen.set(r.sha256, r);
  const k = KNOWN[r.sha256.slice(0, 10)];
  if (!k) unknown.push(r);
  const model = clean((k?.model || String(r.model || "модель не определена")).replace(/^(GAC|Changan)\s+/i, "").replace(/\s*\((\dG|FL)\)$/, "").replace(/^CS75$/, "CS75 FL"));
  const isDump = !k && /\.bin$/i.test(r.fileName) && /GS8 II/.test(model);
  const ext = path.extname(r.storedPath);
  const kind = k?.kind || (isDump ? `Дамп раздела ${r.fileName.replace(/\.bin$/i, "")}` : "Прошивка (не разобрана)");
  const ver = k?.ver || r.softwareVersion || r.firmwareName || r.fileName;
  const newName = clean(`${r.brand} ${model} — ${kind} — ${ver}`) + ext;
  rows.push({ r, k, model, kind, ver, newName, dir: path.join(out, clean(r.brand), clean(model), ...(isDump || /^Дамп/.test(k?.kind || "") ? ["Дамп ГУ V3.1 (2024-08-31)"] : [])) });
}

fs.rmSync(out, { recursive: true, force: true });
let n = 0;
for (const x of rows) {
  fs.mkdirSync(x.dir, { recursive: true });
  const dst = path.join(x.dir, x.newName);
  try {
    fs.linkSync(x.r.storedPath, dst);
  } catch {
    fs.copyFileSync(x.r.storedPath, dst);
  }
  x.dst = dst;
  n++;
}

const mb = (b) => Math.round((b || 0) / 1048576);
const checks = (r) =>
  [r.hashMatched ? "SHA-256 совпал с опубликованным" : r.publishedSha256?.length ? "SHA-256 НЕ совпал" : "опубликованного SHA-256 нет", r.archiveValidation === "valid" ? "архив целый" : `архив: ${r.archiveValidation}`, `антивирус: ${r.malware?.verdict === "clean" ? "чисто" : r.malware?.verdict || "не проверен"}`].join("; ");
rows.sort((a, b) => (a.r.brand + a.model + a.newName).localeCompare(b.r.brand + b.model + b.newName, "ru"));
const head = ["№", "Марка", "Модель", "Год", "Назначение", "Версия", "Платформа", "Файл", "Размер, МБ", "SHA-256", "Проверки", "Примечание", "Источник"];
const lines = [head.map(q).join(";")];
rows.forEach((x, i) => lines.push([i + 1, x.r.brand, x.model, x.k?.year || "", x.kind, x.ver, x.k?.platform || x.r.chipset || "", x.newName, mb(x.r.fileSize), x.r.sha256, checks(x.r), x.k?.note || "", x.r.sourceUrl || x.r.directUrl || ""].map(q).join(";")));
fs.writeFileSync(path.join(out, "ОГЛАВЛЕНИЕ.csv"), "﻿" + lines.join("\r\n"), "utf8");
const md = ["# Прошивки GAC и Changan", "", `Собрано ${new Date().toISOString().slice(0, 10)}. Файлы здесь — жёсткие ссылки на оригиналы в «3 Проверка (карантин)»: места на диске не занимают.`, ""];
let cur = "";
for (const x of rows) {
  const h = `${x.r.brand} ${x.model}`;
  if (h !== cur) (md.push(`## ${h}`, ""), (cur = h));
  md.push(`- **${x.kind}**: ${x.ver}${x.k?.platform ? `, ${x.k.platform}` : ""}. ${mb(x.r.fileSize)} МБ. ${checks(x.r)}.${x.k?.note ? " " + x.k.note : ""}`, `  Файл: \`${path.basename(x.dst)}\``);
}
fs.writeFileSync(path.join(out, "ОГЛАВЛЕНИЕ.md"), md.join("\n"), "utf8");
console.log(`разложено файлов: ${n}, дубликатов записей пропущено: ${recs.length - rows.length}`);
if (unknown.length) console.log("Не разобраны (получили название из каталога):\n" + unknown.map((r) => `  ${r.sha256.slice(0, 10)} ${r.brand} ${r.model} ${r.fileName}`).join("\n"));
