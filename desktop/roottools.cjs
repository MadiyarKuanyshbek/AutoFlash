"use strict";
// Работа с магнитолой с правами root: проверка возможностей, запись файла в /system, запись образа в неактивный слот A/B и откат.
// Вся логика получает функцию adb(args, timeoutMs) -> Promise<{ok, out}>, поэтому проверяется тестами без настоящей магнитолы.
// Ничего здесь не включает защиту «в обход»: если root или запись недоступны, функции возвращают понятную причину и что делать дальше.

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const SHA_RE = /(?<![a-f0-9])[a-f0-9]{64}(?![a-f0-9])/i;
const SERIAL_RE = /^(\d{1,3}(\.\d{1,3}){3}:\d{1,5}|emulator-\d+|[A-Za-z0-9]{6,32})$/;

function sh(serial, cmd) {
  return ["-s", serial, "shell", cmd];
}

/** «[ro.build.type]: [userdebug]» -> {ro.build.type: "userdebug"} */
function parseProps(text) {
  const out = {};
  for (const m of String(text || "").matchAll(/^\[([^\]]+)\]:\s*\[([^\]]*)\]\s*$/gm)) out[m[1]] = m[2];
  return out;
}

/** Вывод `df -k`: свободное место в КБ по точке монтирования. */
function parseDf(text) {
  const res = {};
  for (const line of String(text || "").split(/\r?\n/)) {
    const p = line.trim().split(/\s+/);
    if (p.length >= 6 && /^\d+$/.test(p[1]) && /^\d+$/.test(p[3])) res[p[p.length - 1]] = { totalKb: Number(p[1]), usedKb: Number(p[2]), freeKb: Number(p[3]) };
  }
  return res;
}

/** Имена разделов из `ls /dev/block/by-name` (или ls -l с символьными ссылками). */
function parseByName(text) {
  return [...new Set(String(text || "").split(/\r?\n/).map((l) => l.trim().split(/\s+/)[0]).filter((n) => /^[A-Za-z0-9_.-]+$/.test(n) && !/^(total|ls:)/i.test(n)))];
}

async function sha256Local(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash("sha256");
    fs.createReadStream(file).on("data", (d) => h.update(d)).on("error", reject).on("end", () => resolve(h.digest("hex")));
  });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Получить root: уже root -> adb root (отладочные сборки) -> su. Возвращает {root, via, note}. */
async function ensureRoot(adb, serial, { pause = wait } = {}) {
  const isRoot = async () => /uid=0/.test((await adb(sh(serial, "id"), 15000)).out);
  if (await isRoot()) return { root: true, via: "уже root" };
  const rr = await adb(["-s", serial, "root"], 20000);
  if (!/cannot run as root|not permitted|unauthorized|production builds/i.test(rr.out)) {
    await pause(2500);
    if (String(serial).includes(":")) await adb(["connect", serial], 15000);
    await pause(1500);
    if (await isRoot()) return { root: true, via: "adb root (отладочная сборка)" };
  }
  const su = await adb(sh(serial, "su -c id"), 15000);
  if (/uid=0/.test(su.out)) return { root: true, via: "su" };
  return { root: false, via: null, note: "adb root запрещён и su нет (серийная сборка). Нужен режим загрузчика или официальный путь через флешку." };
}

/**
 * Проверка возможностей магнитолы. Ничего не меняет.
 * Возвращает {root, via, build, type, debuggable, adbSecure, ab, slot, otherSlot, partitions, freeDataMb, freeSystemMb, verity, canWriteSystem, canFlashSlot, notes[]}
 */
async function probe(adb, serial, opts = {}) {
  if (!SERIAL_RE.test(String(serial))) return { ok: false, error: "Некорректное устройство" };
  const r = await ensureRoot(adb, serial, opts);
  const props = parseProps((await adb(sh(serial, "getprop"), 20000)).out);
  const df = parseDf((await adb(sh(serial, "df -k /system /data"), 15000)).out);
  const names = parseByName((await adb(sh(serial, "ls /dev/block/by-name"), 15000)).out);
  const suffix = props["ro.boot.slot_suffix"] || "";
  const ab = props["ro.build.ab_update"] === "true" || !!suffix;
  const other = suffix === "_a" ? "_b" : suffix === "_b" ? "_a" : "";
  const debuggable = props["ro.debuggable"] === "1";
  const verity = props["ro.boot.veritymode"] || props["ro.boot.verifiedbootstate"] || "";
  const info = {
    ok: true,
    root: r.root,
    via: r.via,
    model: props["ro.product.model"] || "",
    build: props["ro.build.display.id"] || "",
    type: props["ro.build.type"] || "",
    tags: props["ro.build.tags"] || "",
    debuggable,
    adbSecure: props["ro.adb.secure"] ?? null,
    ab,
    slot: suffix,
    otherSlot: other,
    partitions: names,
    freeDataMb: df["/data"] ? Math.round(df["/data"].freeKb / 1024) : null,
    freeSystemMb: df["/system"] ? Math.round(df["/system"].freeKb / 1024) : null,
    verity,
    notes: [],
  };
  info.canWriteSystem = r.root && (debuggable || /test-keys/.test(info.tags));
  info.canFlashSlot = r.root && ab && !!other && names.includes(`system${other}`);
  if (!r.root) info.notes.push(r.note || "Нет root: запись в систему невозможна.");
  if (r.root && !debuggable) info.notes.push("Сборка не отладочная: «adb remount» может быть запрещён, запись в /system может потребовать отключения verity.");
  if (ab && !other) info.notes.push("Магнитола A/B, но активный слот определить не удалось: запись образа отключена.");
  if (!ab) info.notes.push("Магнитола без слотов A/B: запись образа раздела без отката недопустима, доступна только запись отдельных файлов.");
  if (info.canFlashSlot && info.freeDataMb !== null && info.freeDataMb < 2300) info.notes.push(`В /data свободно ${info.freeDataMb} МБ: для образа system (2 ГБ) мало, освободите место или перенесите образ через флешку.`);
  if (/enforcing|eio|orange|yellow|red/i.test(verity) && !/disabled/i.test(verity)) info.notes.push(`Защита загрузки: ${verity}. Изменённый образ может не пройти проверку при старте.`);
  return info;
}

/** Включить запись в /system: disable-verity (если нужно) и remount. */
async function remountSystem(adb, serial, opts = {}) {
  const notes = [];
  const rt = await ensureRoot(adb, serial, opts);
  if (!rt.root) return { ok: false, rw: false, error: rt.note || "Нет root" };
  const dv = await adb(["-s", serial, "disable-verity"], 30000);
  if (/reboot/i.test(dv.out)) notes.push("Проверка целостности отключена: требуется перезагрузка магнитолы, затем повторите.");
  await adb(["-s", serial, "remount"], 30000);
  const isRw = async () => /\brw\b/.test((await adb(sh(serial, "mount | grep ' /system '"), 15000)).out) || /\brw\b/.test((await adb(sh(serial, "mount | grep ' / '"), 15000)).out);
  if (await isRw()) return { ok: true, rw: true, notes };
  await adb(sh(serial, "mount -o rw,remount /"), 15000);
  await adb(sh(serial, "mount -o rw,remount /system"), 15000);
  if (await isRw()) return { ok: true, rw: true, notes };
  return { ok: false, rw: false, needsReboot: notes.length > 0, notes, error: "Система осталась только для чтения" + (notes.length ? ": перезагрузите магнитолу и повторите" : ": защита блокирует запись, нужен другой путь (запись образа в неактивный слот)") };
}

/** Записать файл в /system с правами и меткой SELinux, сверить хеш. Оригинал (если был) сохраняется на компьютере. */
async function pushSystemFile(adb, serial, { local, remote, backupLocal, context = "u:object_r:system_file:s0", mode = "644" }) {
  if (!SERIAL_RE.test(String(serial))) return { ok: false, error: "Некорректное устройство" };
  if (!/^\/system\/[A-Za-z0-9_./-]+$/.test(remote) || remote.includes("..")) return { ok: false, error: "Путь на магнитоле должен быть внутри /system" };
  if (!fs.existsSync(local)) return { ok: false, error: "Файл не найден: " + local };
  const want = await sha256Local(local);
  const tmp = `/data/local/tmp/af_${crypto.randomBytes(4).toString("hex")}`;
  const push = await adb(["-s", serial, "push", local, tmp], 30 * 60 * 1000);
  if (!push.ok && !/pushed|bytes in/i.test(push.out)) return { ok: false, error: "Передача не удалась: " + push.out.slice(0, 200) };
  const got = (String((await adb(sh(serial, `sha256sum ${tmp}`), 5 * 60 * 1000)).out).match(SHA_RE) || [])[0]?.toLowerCase();
  if (got !== want) {
    await adb(sh(serial, `rm -f ${tmp}`), 15000);
    return { ok: false, error: "Хеш на магнитоле не совпал или не получен, файл не записан" };
  }
  let backedUp = null;
  const exists = /YES/.test((await adb(sh(serial, `test -e ${remote} && echo YES`), 15000)).out);
  if (exists && backupLocal) {
    fs.mkdirSync(path.dirname(backupLocal), { recursive: true });
    const pull = await adb(["-s", serial, "pull", remote, backupLocal], 30 * 60 * 1000);
    if (!fs.existsSync(backupLocal)) {
      await adb(sh(serial, `rm -f ${tmp}`), 15000);
      return { ok: false, error: "Не удалось сохранить оригинал перед заменой: " + pull.out.slice(0, 200) };
    }
    backedUp = backupLocal;
  }
  const dir = remote.replace(/\/[^/]+$/, "");
  const cmd = `mkdir -p ${dir} && cp ${tmp} ${remote} && chmod ${mode} ${remote} && chown root:root ${remote} && chcon ${context} ${remote}; rm -f ${tmp}`;
  const wr = await adb(sh(serial, cmd), 5 * 60 * 1000);
  if (/read-only|Read-only|Permission denied|Operation not permitted/i.test(wr.out)) return { ok: false, error: "Запись в /system запрещена: сначала «Разрешить запись в систему»", detail: wr.out.slice(0, 200) };
  const after = (String((await adb(sh(serial, `sha256sum ${remote}`), 5 * 60 * 1000)).out).match(SHA_RE) || [])[0]?.toLowerCase();
  if (after !== want) return { ok: false, error: "После записи хеш файла на магнитоле не совпал", detail: wr.out.slice(0, 200) };
  return { ok: true, remote, sha256: want, replacedExisting: exists, backup: backedUp };
}

/**
 * Записать образ раздела в НЕАКТИВНЫЙ слот A/B. Текущая система не трогается, поэтому откат — просто переключить слот обратно.
 * confirm должен быть true: функция необратимо перезаписывает неактивный раздел.
 */
async function flashInactiveSlot(adb, serial, { image, base = "system", confirm = false, onStep = () => {}, pause }) {
  if (!confirm) return { ok: false, error: "Нужно явное подтверждение: неактивный раздел будет перезаписан" };
  if (!/^[a-z0-9_]{2,16}$/.test(base)) return { ok: false, error: "Некорректное имя раздела" };
  if (!fs.existsSync(image)) return { ok: false, error: "Файл образа не найден" };
  const info = await probe(adb, serial, pause ? { pause } : {});
  if (!info.ok) return info;
  if (!info.canFlashSlot) return { ok: false, error: "Запись в неактивный слот недоступна: " + (info.notes[0] || "нет root или нет слотов A/B"), info };
  const size = fs.statSync(image).size;
  const want = await sha256Local(image);
  const target = `/dev/block/by-name/${base}${info.otherSlot}`;
  const devSize = Number(String((await adb(sh(serial, `blockdev --getsize64 ${target}`), 15000)).out).trim());
  if (!devSize || devSize < size) return { ok: false, error: `Раздел ${base}${info.otherSlot} меньше образа (${devSize || "?"} < ${size}): запись отменена`, info };
  if (info.freeDataMb !== null && info.freeDataMb * 1048576 < size + 200 * 1048576) return { ok: false, error: `В /data мало места (${info.freeDataMb} МБ) для образа ${(size / 1048576).toFixed(0)} МБ`, info };
  const tmp = "/data/local/tmp/af_slot.img";
  onStep("Передаю образ на магнитолу");
  const push = await adb(["-s", serial, "push", image, tmp], 4 * 60 * 60 * 1000);
  if (!push.ok && !/pushed|bytes in/i.test(push.out)) return { ok: false, error: "Передача не удалась: " + push.out.slice(0, 200) };
  onStep("Сверяю хеш на магнитоле");
  const got = (String((await adb(sh(serial, `sha256sum ${tmp}`), 30 * 60 * 1000)).out).match(SHA_RE) || [])[0]?.toLowerCase();
  if (got !== want) {
    await adb(sh(serial, `rm -f ${tmp}`), 15000);
    return { ok: false, error: "Хеш образа на магнитоле не совпал: ничего не записано" };
  }
  onStep(`Записываю в ${base}${info.otherSlot}`);
  const dd = await adb(sh(serial, `dd if=${tmp} of=${target} bs=4194304 conv=fsync`), 60 * 60 * 1000);
  if (/error|No space|Permission denied|Read-only/i.test(dd.out) && !/records out/i.test(dd.out)) {
    await adb(sh(serial, `rm -f ${tmp}`), 15000);
    return { ok: false, error: "Запись раздела не удалась: " + dd.out.slice(0, 200) };
  }
  onStep("Проверяю записанное чтение обратно");
  const blocks = Math.ceil(size / 4194304);
  const back = (String((await adb(sh(serial, `dd if=${target} bs=4194304 count=${blocks} 2>/dev/null | head -c ${size} | sha256sum`), 60 * 60 * 1000)).out).match(SHA_RE) || [])[0]?.toLowerCase();
  await adb(sh(serial, `rm -f ${tmp}`), 15000);
  if (back !== want) return { ok: false, error: "Проверка чтением обратно не совпала: слот НЕ переключён, текущая система не тронута", info };
  return { ok: true, written: `${base}${info.otherSlot}`, bytes: size, sha256: want, currentSlot: info.slot, nextSlot: info.otherSlot, note: "Образ записан и проверен. Слот ещё не переключён." };
}

/** Переключить активный слот (откат = переключить обратно). index: 0 = _a, 1 = _b. */
async function setActiveSlot(adb, serial, index, opts = {}) {
  if (index !== 0 && index !== 1) return { ok: false, error: "Слот: 0 или 1" };
  const rt = await ensureRoot(adb, serial, opts);
  if (!rt.root) return { ok: false, error: rt.note || "Нет root" };
  const r = await adb(sh(serial, `bootctl set-active-boot-slot ${index}`), 30000);
  const cur = await adb(sh(serial, "bootctl get-current-slot"), 15000);
  if (/not found|inaccessible|error/i.test(r.out)) return { ok: false, error: "bootctl недоступен или вернул ошибку: " + r.out.slice(0, 200) };
  return { ok: true, requested: index, current: String(cur.out).trim(), note: "Слот переключён: перезагрузите магнитолу. Если новая система не стартует, магнитола вернётся на прежний слот сама; вручную: переключить обратно." };
}


/**
 * Язык и часовой пояс на уже работающей магнитоле. Нужны, потому что значения «по умолчанию» из прошивки
 * не заменяют то, что уже сохранено в данных машины. Требует root. После этого нужна перезагрузка магнитолы.
 * В Android 9 в прошивке GS8 II таблица часовых поясов 2018 года: Asia/Almaty там UTC+6, а в Казахстане с 2024 года UTC+5,
 * поэтому по умолчанию берём Asia/Aqtobe (UTC+5 без перевода часов).
 */
async function applyRegional(adb, serial, { locale = "ru-RU", timezone = "Asia/Aqtobe" } = {}, opts = {}) {
  if (!SERIAL_RE.test(String(serial))) return { ok: false, error: "Некорректное устройство" };
  if (!/^[a-z]{2,3}-[A-Z]{2}$/.test(locale)) return { ok: false, error: "Некорректный язык" };
  if (!/^[A-Za-z]+\/[A-Za-z_]+$/.test(timezone)) return { ok: false, error: "Некорректный часовой пояс" };
  const rt = await ensureRoot(adb, serial, opts);
  if (!rt.root) return { ok: false, error: rt.note || "Нет root: язык и время можно сменить в настройках магнитолы вручную" };
  const [lang, country] = locale.split("-");
  for (const c of [`setprop persist.sys.locale ${locale}`, `setprop persist.sys.language ${lang}`, `setprop persist.sys.country ${country}`, `setprop persist.sys.timezone ${timezone}`, "settings put global auto_time_zone 0"]) await adb(sh(serial, c), 15000);
  const read = async (k) => String((await adb(sh(serial, `getprop ${k}`), 15000)).out).trim();
  const got = { locale: await read("persist.sys.locale"), timezone: await read("persist.sys.timezone") };
  if (got.locale !== locale || got.timezone !== timezone) return { ok: false, error: "Магнитола не приняла значения (свойства только для чтения?)", got };
  // Клавиатура: если на магнитоле есть стандартная Android-клавиатура (в ней есть русская раскладка), включаем и выбираем её. Не получилось: не ошибка.
  const LATIN = "com.android.inputmethod.latin/.LatinIME";
  let keyboard = false;
  const imes = String((await adb(sh(serial, "ime list -s"), 15000)).out);
  if (imes.split(/\r?\n/).some((l) => l.trim() === LATIN)) {
    await adb(sh(serial, `ime enable ${LATIN}`), 15000);
    await adb(sh(serial, `ime set ${LATIN}`), 15000);
    keyboard = String((await adb(sh(serial, "settings get secure default_input_method"), 15000)).out).trim() === LATIN;
  }
  return { ok: true, got, keyboard, note: "Значения записаны." + (keyboard ? " Выбрана стандартная клавиатура (есть русская раскладка)." : " Клавиатуру не меняли: если нет русской раскладки, выберите её в настройках.") + " Перезагрузите магнитолу, чтобы язык и время применились везде." };
}

/** По имени файла образа определяет раздел: system, vendor или boot. Не нашли: null. */
function guessBase(file) {
  const m = /(?:^|[^a-z])(system|vendor|boot)(?:[^a-z]|$)/i.exec(path.basename(String(file || "")));
  return m ? m[1].toLowerCase() : null;
}

/** Снимает образ раздела с работающей магнитолы на компьютер (резервная копия и основа для своей сборки). Читает, ничего не пишет в разделы.
 * name: "system", "boot", "vendor"… (для A/B берётся активный слот). Образ копируется через /data/local/tmp и сверяется по sha256 на обеих сторонах. */
async function dumpPartition(adb, serial, { name, outDir, onStep = () => {}, pause } = {}) {
  if (!SERIAL_RE.test(String(serial))) return { ok: false, error: "Некорректное устройство" };
  if (!/^[a-z0-9_]{2,24}$/.test(String(name || ""))) return { ok: false, error: "Некорректное имя раздела" };
  if (!outDir) return { ok: false, error: "Не указана папка для образа" };
  const info = await probe(adb, serial, pause ? { pause } : {});
  if (!info.ok) return info;
  if (!info.root) return { ok: false, error: "Для снятия образа нужен root на магнитоле", info };
  const part = info.partitions.includes(name) ? name : info.partitions.includes(name + info.slot) ? name + info.slot : null;
  if (!part) return { ok: false, error: `На магнитоле нет раздела ${name}${info.slot}`, info };
  const src = `/dev/block/by-name/${part}`;
  const size = Number(String((await adb(sh(serial, `blockdev --getsize64 ${src}`), 15000)).out).trim());
  if (!size) return { ok: false, error: "Не удалось узнать размер раздела", info };
  if (info.freeDataMb !== null && info.freeDataMb * 1048576 < size + 200 * 1048576) return { ok: false, error: `В /data мало места (${info.freeDataMb} МБ) для копии ${(size / 1048576).toFixed(0)} МБ`, info };
  const tmp = `/data/local/tmp/af_dump_${part}.img`;
  onStep(`Копирую ${part} на самой магнитоле`);
  await adb(sh(serial, `dd if=${src} of=${tmp} bs=4194304`), 60 * 60 * 1000);
  const devSize = Number(String((await adb(sh(serial, `stat -c %s ${tmp}`), 15000)).out).trim());
  if (devSize !== size) {
    await adb(sh(serial, `rm -f ${tmp}`), 15000);
    return { ok: false, error: `Копия на магнитоле неполная (${devSize || 0} из ${size} байт)` };
  }
  const want = (String((await adb(sh(serial, `sha256sum ${tmp}`), 30 * 60 * 1000)).out).match(SHA_RE) || [])[0]?.toLowerCase();
  if (!want) {
    await adb(sh(serial, `rm -f ${tmp}`), 15000);
    return { ok: false, error: "Магнитола не посчитала контрольную сумму (нет sha256sum)" };
  }
  onStep("Переношу образ на компьютер");
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `${part}.img`);
  const pull = await adb(["-s", serial, "pull", tmp, file], 4 * 60 * 60 * 1000);
  await adb(sh(serial, `rm -f ${tmp}`), 15000);
  if (!fs.existsSync(file)) return { ok: false, error: "Не удалось перенести образ: " + String(pull.out).slice(0, 200) };
  onStep("Сверяю на компьютере");
  const got = await sha256Local(file);
  if (got !== want || fs.statSync(file).size !== size) {
    fs.rmSync(file, { force: true });
    return { ok: false, error: "Образ на компьютере не совпал с магнитолой: файл удалён" };
  }
  fs.writeFileSync(path.join(outDir, `${part}.sha256`), `${got} *${part}.img\n`);
  return { ok: true, file, partition: part, bytes: size, sha256: got, model: info.model, build: info.build };
}

module.exports = { guessBase, dumpPartition, applyRegional, parseProps, parseDf, parseByName, ensureRoot, probe, remountSystem, pushSystemFile, flashInactiveSlot, setActiveSlot, sha256Local, SERIAL_RE };
