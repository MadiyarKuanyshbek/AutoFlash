"use strict";
// Навигация для Казахстана без интернета: OsmAnd + офлайн-карта. Ставится на магнитолу по ADB.
// Все файлы сверяются с SHA256SUMS из папки пакета до отправки и по размеру/хешу на самой магнитоле после.
// adb(args, timeoutMs) -> Promise<{ok, out}> передаётся снаружи, поэтому логика проверяется тестами без магнитолы.

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const SERIAL_RE = /^(\d{1,3}(\.\d{1,3}){3}:\d{1,5}|emulator-\d+|[A-Za-z0-9]{6,32})$/;
const SHA_RE = /(?<![a-f0-9])[a-f0-9]{64}(?![a-f0-9])/i;
const PKG = "net.osmand.plus";
const MAP_DIR = `/sdcard/Android/data/${PKG}/files`;

function sha256Local(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash("sha256");
    fs.createReadStream(file).on("data", (d) => h.update(d)).on("error", reject).on("end", () => resolve(h.digest("hex")));
  });
}

/** Читает пакет: ищет .apk и .obf и SHA256SUMS. Возвращает {ok, apk, map, sums} или причину. */
function readPackage(dir) {
  try {
    if (!dir || !fs.existsSync(dir)) return { ok: false, error: "Папка пакета «Навигация Казахстан» не найдена" };
    const files = fs.readdirSync(dir);
    const apk = files.find((f) => /\.apk$/i.test(f));
    const map = files.find((f) => /\.obf$/i.test(f));
    if (!apk || !map) return { ok: false, error: "В папке пакета нет приложения (.apk) или карты (.obf)" };
    if (!/^[A-Za-z0-9_.+-]+$/.test(map)) return { ok: false, error: "Недопустимое имя файла карты" };
    const sums = {};
    const sf = path.join(dir, "SHA256SUMS.txt");
    if (!fs.existsSync(sf)) return { ok: false, error: "Нет файла SHA256SUMS.txt: без контрольных сумм ставить нельзя" };
    for (const l of fs.readFileSync(sf, "utf8").split(/\r?\n/)) {
      const m = /^([a-f0-9]{64}) [ *](.+)$/i.exec(l.trim());
      if (m) sums[m[2]] = m[1].toLowerCase();
    }
    if (!sums[apk] || !sums[map]) return { ok: false, error: "Для приложения или карты нет записи в SHA256SUMS.txt" };
    return { ok: true, dir, apk, map, sums, apkSize: fs.statSync(path.join(dir, apk)).size, mapSize: fs.statSync(path.join(dir, map)).size };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
}

/** Ставит OsmAnd и кладёт карту. Ничего не стирает на магнитоле, кроме временного файла. */
async function installNavKz(adb, serial, { dir, onStep = () => {} }) {
  if (!SERIAL_RE.test(String(serial))) return { ok: false, error: "Некорректное устройство" };
  const pkg = readPackage(dir);
  if (!pkg.ok) return pkg;
  onStep("Проверяю файлы пакета");
  for (const f of [pkg.apk, pkg.map]) {
    const h = await sha256Local(path.join(dir, f));
    if (h !== pkg.sums[f]) return { ok: false, error: `Контрольная сумма ${f} не совпала с SHA256SUMS.txt: файл повреждён` };
  }
  const sh = (cmd) => ["-s", serial, "shell", cmd];
  // место на карте памяти магнитолы
  const df = String((await adb(sh("df -k /sdcard"), 15000)).out).split(/\r?\n/).map((l) => l.trim().split(/\s+/)).find((p) => p.length >= 4 && /^\d+$/.test(p[3]));
  const freeKb = df ? Number(df[3]) : null;
  if (freeKb !== null && freeKb * 1024 < pkg.mapSize + 200 * 1048576) return { ok: false, error: `На магнитоле мало места: свободно ${Math.round(freeKb / 1024)} МБ, нужно около ${Math.round(pkg.mapSize / 1048576) + 200} МБ` };
  onStep("Устанавливаю OsmAnd");
  const ins = await adb(["-s", serial, "install", "-r", path.join(dir, pkg.apk)], 10 * 60 * 1000);
  if (!/^\s*Success/im.test(ins.out)) return { ok: false, error: "Установка OsmAnd не удалась: " + String(ins.out).trim().slice(0, 300) };
  onStep("Передаю карту");
  const tmp = `/sdcard/AutoFlash/${pkg.map}.part`;
  const dest = `${MAP_DIR}/${pkg.map}`;
  await adb(sh(`mkdir -p /sdcard/AutoFlash ${MAP_DIR}`), 15000);
  const push = await adb(["-s", serial, "push", path.join(dir, pkg.map), tmp], 4 * 60 * 60 * 1000);
  if (!push.ok && !/pushed|bytes in/i.test(push.out)) return { ok: false, error: "Передача карты не удалась: " + String(push.out).slice(0, 200), appInstalled: true };
  onStep("Сверяю карту на магнитоле");
  const size = Number(String((await adb(sh(`stat -c %s ${tmp}`), 15000)).out).trim());
  if (size !== pkg.mapSize) {
    await adb(sh(`rm -f ${tmp}`), 15000);
    return { ok: false, error: `Размер карты на магнитоле ${size || "неизвестен"}, ожидалось ${pkg.mapSize}: временный файл удалён`, appInstalled: true };
  }
  const got = (String((await adb(sh(`sha256sum ${tmp}`), 30 * 60 * 1000)).out).match(SHA_RE) || [])[0]?.toLowerCase();
  if (got && got !== pkg.sums[pkg.map]) {
    await adb(sh(`rm -f ${tmp}`), 15000);
    return { ok: false, error: "Контрольная сумма карты на магнитоле не совпала: временный файл удалён", appInstalled: true };
  }
  await adb(sh(`mv ${tmp} ${dest}`), 60000);
  const fin = Number(String((await adb(sh(`stat -c %s ${dest}`), 15000)).out).trim());
  if (fin !== pkg.mapSize) return { ok: false, error: "Не удалось поместить карту в папку OsmAnd", appInstalled: true };
  return { ok: true, app: pkg.apk, map: pkg.map, mapBytes: pkg.mapSize, verifiedOnDevice: !!got, note: "OsmAnd установлен, карта Казахстана на месте. Откройте OsmAnd: карта подхватится сама. Русский голос скачайте один раз в настройках приложения." };
}

module.exports = { readPackage, installNavKz, sha256Local, MAP_DIR, PKG };
