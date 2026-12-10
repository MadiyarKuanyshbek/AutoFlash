// Наши готовые (изменённые) прошивки: папка «13 Изменённые (наши)\<Машина>\<Версия>». Чтение списка и проверка контрольных сумм.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const FOLDER = "13 Изменённые (наши)";

const dirs = (d) => {
  try {
    return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return [];
  }
};

/** SHA256SUMS: «<хеш>  <имя>» или «<хеш> *<имя>», переводы строк любые. */
function parseSums(text) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^([0-9a-fA-F]{64})\s+\*?(.+?)\s*$/.exec(line);
    if (m) out[m[2]] = m[1].toLowerCase();
  }
  return out;
}

const read = (f) => {
  try {
    return fs.readFileSync(f, "utf8");
  } catch {
    return "";
  }
};

/** Список готовых сборок из папки base («…\Документы\AutoFlash»). */
function listBuilds(base) {
  const root = path.join(base, FOLDER);
  const out = [];
  for (const car of dirs(root)) {
    for (const version of dirs(path.join(root, car))) {
      const dir = path.join(root, car, version);
      const sums = parseSums(read(path.join(dir, "SHA256SUMS.txt")));
      const images = fs
        .readdirSync(dir)
        .filter((n) => /\.(bin|img)$/i.test(n))
        .map((n) => ({ file: n, bytes: fs.statSync(path.join(dir, n)).size, unchanged: /без изменений/i.test(n), hasSum: !!sums[n] }));
      if (!images.length) continue;
      const about = read(path.join(dir, "ЧИТАЙ.txt")).split(/\r?\n/).filter((l) => l.trim().startsWith("- ")).map((l) => l.trim().slice(2));
      out.push({ car, version, dir, images, about });
    }
  }
  return out.sort((a, b) => a.car.localeCompare(b.car) || b.version.localeCompare(a.version, "ru", { numeric: true }));
}

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash("sha256");
    fs.createReadStream(file).on("data", (d) => h.update(d)).on("error", reject).on("end", () => resolve(h.digest("hex")));
  });
}

/** Пересчитать суммы всех файлов сборки и сравнить с SHA256SUMS.txt. */
async function verifyBuild(base, dir) {
  const root = path.resolve(base, FOLDER);
  const d = path.resolve(String(dir || ""));
  if (!d.startsWith(root + path.sep)) return { ok: false, error: "Папка вне «Изменённые (наши)»" };
  const sums = parseSums(read(path.join(d, "SHA256SUMS.txt")));
  const names = Object.keys(sums);
  if (!names.length) return { ok: false, error: "Нет файла SHA256SUMS.txt: сверить не с чем" };
  const bad = [];
  for (const n of names) {
    const f = path.join(d, path.basename(n));
    if (!fs.existsSync(f)) bad.push(`${n}: файла нет`);
    else if ((await sha256File(f)) !== sums[n]) bad.push(`${n}: сумма не совпала`);
  }
  return bad.length ? { ok: false, error: bad.join("; ") } : { ok: true, checked: names.length };
}

/**
 * Подходит ли наш образ к этой магнитоле (по ro.product.device). Только для файлов из «13 Изменённые (наши)»:
 * про чужие файлы приложение ничего не знает и не запрещает.
 */
const TARGETS = [
  { car: /^GAC GS8 II$/i, version: /^v4(?![0-9])/i, device: "ac8x_demo" },
  { car: /^GAC GS8 II$/i, version: /^v5(?![0-9])/i, device: "cbihu12" },
  { car: /^Changan CS55 Plus$/i, version: /./, device: "spm8666p1_64_car" },
  { car: /^Changan Hunter Plus$/i, version: /./, device: "spm8666p2_64_car" },
];
function compatible(image, device) {
  // Сборка из копии машины сама говорит, для какого устройства она сделана.
  try {
    const info = JSON.parse(fs.readFileSync(path.join(path.dirname(String(image)), "СБОРКА.json"), "utf8"));
    const have = String(device || "").trim().toLowerCase();
    return have === info.device ? { ok: true, known: true } : { ok: false, known: true, error: `Этот образ сделан для «${info.device}», а подключена «${have || "не определена"}». Запись отменена.` };
  } catch {
    // обычная сборка по таблице ниже
  }
  const parts = path.resolve(String(image)).split(path.sep);
  const i = parts.lastIndexOf(FOLDER);
  if (i < 0 || parts.length < i + 4) return { ok: true, known: false };
  const [car, version] = [parts[i + 1], parts[i + 2]];
  const t = TARGETS.find((x) => x.car.test(car) && x.version.test(version));
  if (!t) return { ok: false, known: true, error: `Для сборки «${car} · ${version}» не указано, для какой магнитолы она: запись отменена` };
  const dev = String(device || "").trim().toLowerCase();
  if (dev !== t.device) return { ok: false, known: true, error: `Этот образ для «${car}» (магнитола ${t.device}), а подключена «${dev || "не определена"}». Запись отменена: чужая прошивка может не дать магнитоле запуститься.` };
  return { ok: true, known: true };
}

module.exports = { FOLDER, listBuilds, verifyBuild, parseSums, compatible };
