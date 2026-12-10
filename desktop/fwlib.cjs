// Офлайн-каталог прошивок: копия файла, SHA-256, структура архива, проверка целостности, метаданные и подпись.
// Подписи только обнаруживаются — ничего не обходится и в файлах ничего не меняется.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFile } = require("child_process");

const ARCHIVES = ["zip", "apk", "7z", "rar", "tar", "gzip", "xz", "bzip2"];
const MAX_ENTRIES = 500;

function sevenTest(sevenZ, file) {
  return new Promise((resolve) => {
    execFile(sevenZ, ["t", file, "-y", "-p-"], { windowsHide: true, timeout: 20 * 60 * 1000, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      const out = `${stdout || ""}${stderr || ""}`;
      if (!err && /Everything is Ok/i.test(out)) return resolve({ status: "ok", detail: "архив распаковывается без ошибок (контрольные суммы записей сошлись)" });
      if (/password|encrypted/i.test(out)) return resolve({ status: "not_checked", detail: "архив зашифрован: содержимое не проверялось" });
      resolve({ status: "failed", detail: "проверка архива нашла ошибки: файл повреждён или неполный" });
    });
  });
}

/** Метаданные из пакета AutoFlash (.afpkg) с проверкой контрольной суммы каждого сегмента. */
function readPackage(file, size) {
  if (size > 64 * 1024 * 1024) return null;
  let p;
  try {
    p = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
  if (!p || p.format !== "autoflash-package" || !p.target || !Array.isArray(p.segments)) return null;
  const intact = p.segments.length > 0 && p.segments.every((s) => crypto.createHash("sha256").update(Buffer.from(String(s.dataBase64), "base64")).digest("hex") === String(s.sha256).toLowerCase());
  const cars = Array.isArray(p.target.vehicles) ? p.target.vehicles : [];
  const brands = [...new Set(cars.map((c) => c.make).filter(Boolean))];
  const from = cars.map((c) => c.from).filter(Number.isInteger);
  const to = cars.map((c) => c.to).filter(Number.isInteger);
  return {
    integrity: intact ? { status: "ok", detail: "контрольные суммы всех сегментов пакета сошлись" } : { status: "failed", detail: "контрольная сумма сегмента не сошлась" },
    version: String(p.version || ""),
    packageId: String(p.id || ""),
    title: String(p.title || ""),
    target: {
      brand: brands.length === 1 ? brands[0] : undefined,
      models: [...new Set(cars.map((c) => c.model).filter(Boolean))],
      yearFrom: from.length ? Math.min(...from) : undefined,
      yearTo: to.length ? Math.max(...to) : undefined,
      softwareNumbers: Array.isArray(p.target.softwareNumbers) ? p.target.softwareNumbers.map(String) : [],
    },
  };
}

const text = (v, n = 120) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : undefined);
const texts = (v) => (Array.isArray(v) ? v.map((x) => text(String(x))).filter(Boolean).slice(0, 40) : []);
const year = (v) => (Number.isInteger(v) && v > 1980 && v < 2100 ? v : undefined);

function cleanTarget(t = {}) {
  return { brand: text(t.brand), models: texts(t.models), yearFrom: year(t.yearFrom), yearTo: year(t.yearTo), markets: texts(t.markets), ecuType: text(t.ecuType), hardwareNumbers: texts(t.hardwareNumbers), softwareNumbers: texts(t.softwareNumbers), fromVersions: texts(t.fromVersions), packageIds: texts(t.packageIds) };
}

function create({ root, analyzeDeep, sha256File, find7z, safeName }) {
  const indexFile = () => path.join(root(), "catalog.json");
  const load = () => {
    try {
      const x = JSON.parse(fs.readFileSync(indexFile(), "utf8"));
      return Array.isArray(x) ? x : [];
    } catch (e) {
      if (e.code === "ENOENT") return [];
      // Испорченный каталог не перезаписываем: откладываем в сторону, чтобы можно было восстановить.
      fs.renameSync(indexFile(), `${indexFile()}.broken-${Date.now()}`);
      return [];
    }
  };
  const save = (list) => {
    fs.mkdirSync(root(), { recursive: true });
    const tmp = `${indexFile()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(list, null, 1), "utf8");
    fs.renameSync(tmp, indexFile());
  };
  const fileOf = (e) => path.join(root(), e.folder, e.name);
  const event = (e, what) => (e.history = [...(e.history || []), { at: Date.now(), what }].slice(-100));
  let queue = Promise.resolve();
  const locked = (fn) => {
    const p = queue.then(fn, fn);
    queue = p.catch(() => undefined);
    return p;
  };

  async function integrityOf(file, report) {
    const problems = report.archive.problems || [];
    if (report.archive.valid === false || problems.length) return { status: "failed", detail: problems.join("; ") || "оглавление архива повреждено" };
    if (!ARCHIVES.includes(report.format)) return { status: "not_checked", detail: "не архив: проверяется только SHA-256" };
    const z = find7z();
    return z ? sevenTest(z, file) : { status: "not_checked", detail: "7-Zip не установлен: распаковка не проверялась" };
  }

  const add = (source) =>
    locked(async () => {
      const stat = fs.statSync(source);
      if (!stat.isFile() || !stat.size) return { ok: false, error: "Это пустой файл или не файл" };
      const name = path.basename(source);
      const report = await analyzeDeep(source, name);
      if (report.executableFound && (report.format === "pe" || report.format === "elf")) return { ok: false, error: "Это программа, а не прошивка: такие файлы не принимаются" };
      const list = load();
      const same = list.find((e) => e.sha256 === report.sha256);
      if (same) return { ok: true, duplicate: true, item: same };
      const folder = `${report.sha256.slice(0, 12)}`;
      const dir = path.join(root(), folder);
      const stored = safeName(name, 120);
      fs.mkdirSync(dir, { recursive: true });
      const dst = path.join(dir, stored);
      await fs.promises.copyFile(source, dst);
      if ((await sha256File(dst)) !== report.sha256) {
        fs.rmSync(dir, { recursive: true, force: true });
        return { ok: false, error: "Копия не совпала с оригиналом: проверьте диск и повторите" };
      }
      const pkg = readPackage(dst, stat.size);
      const m = report.metadata || {};
      const entry = {
        id: report.sha256,
        folder,
        name: stored,
        title: pkg?.title || name,
        size: stat.size,
        sha256: report.sha256,
        addedAt: Date.now(),
        format: report.format,
        formatLabel: pkg ? "Пакет прошивки AutoFlash" : report.formatLabel,
        archive: { entries: report.archive.entries, listing: (report.archive.listing || []).slice(0, MAX_ENTRIES), problems: report.archive.problems },
        integrity: pkg?.integrity || (await integrityOf(dst, report)),
        signature: report.signature,
        metadata: m,
        warnings: report.warnings,
        version: pkg?.version || m.softwareVersion || m.incremental || m.versionFromName || "",
        packageId: pkg?.packageId || "",
        target: cleanTarget(pkg?.target || { brand: m.brand, models: m.productModel ? [m.productModel] : [], softwareNumbers: m.buildId ? [m.buildId] : [] }),
        confirmed: [],
        history: [],
      };
      event(entry, "добавлен в каталог");
      save([...load(), entry]);
      return { ok: true, item: entry };
    });

  const list = () => load().map((e) => ({ ...e, missing: !fs.existsSync(fileOf(e)) }));

  const verify = (id) =>
    locked(async () => {
      const all = load();
      const e = all.find((x) => x.id === id);
      if (!e) return { ok: false, error: "Записи нет в каталоге" };
      const f = fileOf(e);
      let status;
      if (!fs.existsSync(f)) status = { status: "failed", detail: "файла нет на диске" };
      else if ((await sha256File(f)) !== e.sha256) status = { status: "failed", detail: "SHA-256 не совпал: файл изменён или повреждён" };
      else status = readPackage(f, e.size)?.integrity || (await integrityOf(f, await analyzeDeep(f, e.name)));
      e.integrity = status;
      event(e, `проверка: ${status.detail}`);
      save(all);
      return { ok: status.status !== "failed", item: e, error: status.status === "failed" ? status.detail : undefined };
    });

  /** Правка того, для чего сделана прошивка, и подтверждение успешной установки. Сам файл не меняется. */
  const update = (id, patch = {}) =>
    locked(async () => {
      const all = load();
      const e = all.find((x) => x.id === id);
      if (!e) return { ok: false, error: "Записи нет в каталоге" };
      if (patch.title !== undefined) e.title = text(patch.title, 160) || e.name;
      if (patch.version !== undefined) e.version = text(patch.version) || "";
      if (patch.packageId !== undefined) e.packageId = text(patch.packageId) || "";
      if (patch.target) {
        e.target = cleanTarget(patch.target);
        // Описание пакета изменилось: прежние подтверждения к нему не относятся.
        e.confirmed = [];
        event(e, "изменено описание совместимости");
      }
      const c = patch.confirm;
      if (c && text(c.hardwareNumber) && text(c.softwareNumber)) {
        e.confirmed = [...(e.confirmed || []), { hardwareNumber: text(c.hardwareNumber), softwareNumber: text(c.softwareNumber), at: Date.now() }];
        event(e, `подтверждена установка: ${c.hardwareNumber} / ${c.softwareNumber}`);
      }
      save(all);
      return { ok: true, item: e };
    });

  const remove = (id, trash) =>
    locked(async () => {
      const all = load();
      const e = all.find((x) => x.id === id);
      if (!e) return { ok: false, error: "Записи нет в каталоге" };
      const dir = path.join(root(), e.folder);
      if (fs.existsSync(dir)) await trash(dir);
      save(all.filter((x) => x.id !== id));
      return { ok: true };
    });

  return { add, list, verify, update, remove };
}

module.exports = { create, readPackage, cleanTarget, sevenTest };
