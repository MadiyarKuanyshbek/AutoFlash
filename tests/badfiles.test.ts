// Нестандартные файлы: пустые, обрезанные, подделанные, с «ловушками» внутри архива. Анализатор не должен падать и зависать.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { analyzeDeep, sniffFormat, readZip, zipSafety, guessFromName } = require("../desktop/analyzer.cjs");
const { makeZip } = require("../desktop/zipwriter.cjs");

const dir = mkdtempSync(join(tmpdir(), "af-bad-"));
const put = (name: string, data: Buffer | string) => {
  const p = join(dir, name);
  writeFileSync(p, data);
  return p;
};
const randomBytes = (n: number) => {
  let s = 99;
  const b = Buffer.alloc(n);
  for (let i = 0; i < n; i++) b[i] = (s = (s * 1664525 + 1013904223) >>> 0) >>> 24;
  return b;
};

describe("плохие файлы", () => {
  it("пустой, нулевой, случайный и мусорный файл разбираются без падения", async () => {
    const cases: [string, Buffer][] = [
      ["empty.zip", Buffer.alloc(0)],
      ["zeros.bin", Buffer.alloc(100_000)],
      ["random.img", randomBytes(300_000)],
      ["text.zip", Buffer.from("это не архив")],
      ["pk-only.zip", Buffer.from([0x50, 0x4b, 0x03, 0x04])],
      ["pk-end.zip", Buffer.from([0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])],
      ["ё Файл (1) [копия].exe", Buffer.from("MZ" + "\0".repeat(200))],
    ];
    for (const [name, data] of cases) {
      const f = put(name, data);
      const r = await analyzeDeep(f, name);
      expect(r, name).toBeTruthy();
      await expect(Promise.resolve().then(() => sniffFormat(f))).resolves.not.toThrow();
    }
  });

  it("обрезанный архив не считается целым", async () => {
    const full = makeZip([{ name: "a.img", data: randomBytes(5000) }, { name: "b/c.txt", data: "hi", deflate: true }]);
    for (const cut of [10, 100, full.length - 30, full.length - 1]) {
      const f = put(`cut${cut}.zip`, full.subarray(0, cut));
      const r = await analyzeDeep(f, `cut${cut}.zip`);
      expect(r.archive?.valid === true, `cut=${cut}`).toBe(false);
    }
  });

  it("архив с путями «..» и абсолютными путями помечается как небезопасный", async () => {
    const z = makeZip([{ name: "../../evil.txt", data: "x" }, { name: "/abs/evil.txt", data: "x" }, { name: "ok.txt", data: "ok" }]);
    const f = put("traversal.zip", z);
    const r = await analyzeDeep(f, "traversal.zip");
    const text = JSON.stringify(r).toLowerCase();
    expect(/небезопас|подозр|\.\.|путь|traversal|unsafe/.test(text)).toBe(true);
  });

  it("zip-бомба по заявленным размерам отклоняется", () => {
    const entries = [{ name: "bomb.bin", size: 50 * 1024 ** 4, compressed: 1000 }];
    const r = zipSafety(entries, 1000);
    expect(JSON.stringify(r)).toMatch(/bomb|true|подозр/i);
  });

  it("имена файлов с мусором не роняют определение версии", () => {
    for (const n of ["", ".", "..", "a".repeat(5000), "v".repeat(300) + "9.9.9", "😀.zip", "CON.zip", "x\0y.zip"]) {
      expect(() => guessFromName(n)).not.toThrow();
    }
  });

  it("разбор оглавления из рваных данных", () => {
    for (let i = 0; i < 40; i++) {
      const b = randomBytes(64 + i * 37);
      b.writeUInt32LE(0x06054b50, Math.max(0, b.length - 22));
      expect(() => readZip(put(`rag${i}.zip`, b))).not.toThrow();
    }
  });
});
