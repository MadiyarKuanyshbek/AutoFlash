import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { matchesCar } from "../src/core/ourMatch";

const ours = createRequire(import.meta.url)("../desktop/ours.cjs");

describe("наши готовые прошивки", () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "af-ours-"));
  const dir = path.join(base, ours.FOLDER, "Changan CS55 Plus", "v1 тест");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "образ system.bin"), "abc");
  fs.writeFileSync(path.join(dir, "ЧИТАЙ.txt"), "Заголовок\r\n- русский язык\r\n");
  const sum = createHash("sha256").update("abc").digest("hex");
  fs.writeFileSync(path.join(dir, "SHA256SUMS.txt"), `${sum}  образ system.bin\r\n`);

  it("видит сборку, образы и описание", () => {
    const [b] = ours.listBuilds(base);
    expect(b.car).toBe("Changan CS55 Plus");
    expect(b.images).toEqual([{ file: "образ system.bin", bytes: 3, unchanged: false, hasSum: true }]);
    expect(b.about).toEqual(["русский язык"]);
  });
  it("сверяет суммы и замечает подмену", async () => {
    expect(await ours.verifyBuild(base, dir)).toEqual({ ok: true, checked: 1 });
    fs.writeFileSync(path.join(dir, "образ system.bin"), "abd");
    expect((await ours.verifyBuild(base, dir)).ok).toBe(false);
    expect((await ours.verifyBuild(base, base)).error).toMatch(/вне/);
  });
  it("пустая папка не ломает список", () => {
    expect(ours.listBuilds(path.join(base, "нет"))).toEqual([]);
  });
});

describe("compatible: чужую прошивку не записать", () => {
  const img = (car: string, v: string) => path.join("C:/x/AutoFlash", ours.FOLDER, car, v, "образ system.bin");
  it("пускает свой образ и отклоняет чужой", () => {
    expect(ours.compatible(img("Changan CS55 Plus", "v1 тест"), "spm8666p1_64_car" + String.fromCharCode(10)).ok).toBe(true);
    expect(ours.compatible(img("Changan CS55 Plus", "v1 тест"), "spm8666p2_64_car").ok).toBe(false);
    expect(ours.compatible(img("GAC GS8 II", "v4 тест"), "CBIHU12").ok).toBe(false);
    expect(ours.compatible(img("GAC GS8 II", "v5 тест"), "CBIHU12").ok).toBe(true);
    expect(ours.compatible(img("GAC GS8 II", "v4 тест"), "").ok).toBe(false);
  });
  it("новую сборку без указания магнитолы не пускает, посторонний файл не оценивает", () => {
    expect(ours.compatible(img("Haval", "v1"), "any").ok).toBe(false);
    expect(ours.compatible("C:/Downloads/system.img", "any")).toEqual({ ok: true, known: false });
  });
});

describe("matchesCar", () => {
  it("подбирает сборку к машине и не путает варианты", () => {
    expect(matchesCar("GAC GS8 II", { make: "GAC", model: "GS8" })).toBe(true);
    expect(matchesCar("Changan CS55 Plus", { make: "Changan", model: "CS55 Plus" })).toBe(true);
    expect(matchesCar("Changan CS55 Plus", { make: "Changan", model: "CS55" })).toBe(false);
    expect(matchesCar("Changan Hunter Plus", { make: "Changan", model: "Hunter Plus" })).toBe(true);
    expect(matchesCar("GAC GS8 II", { make: "GAC", model: "GS3" })).toBe(false);
  });
});
