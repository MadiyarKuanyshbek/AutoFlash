import { describe, expect, it } from "vitest";
import { ALL_CARS } from "../src/core/cars";
import { COMPARE_CARS, compareFor } from "../src/core/firmwareCompare";

describe("firmwareCompare", () => {
  it("находит GS8 II и не находит другие машины", () => {
    expect(compareFor("GAC", "GS8 II")?.id).toBe("gac-gs8-ii");
    expect(compareFor("Changan", "CS55 Plus")).toBeUndefined();
  });
  it("каждая машина есть в списке машин приложения", () => {
    for (const c of COMPARE_CARS) expect(ALL_CARS.some((a) => a.make === c.make && a.model === c.model)).toBe(true);
  });
  it("режимы и группы приложений заполнены без повторов", () => {
    for (const c of COMPARE_CARS) {
      expect(c.modes.length).toBeGreaterThan(1);
      expect(new Set(c.options.map((o) => o.id)).size).toBe(c.options.length);
      for (const o of c.options) if (o.baseId) expect(c.options.some((b) => b.id === o.baseId && b.detailed)).toBe(true);
      const pk = c.appGroups.flatMap((g) => g.apps.map((a) => a.pkg));
      expect(new Set(pk).size).toBe(pk.length);
    }
  });
});

describe("наши сборки", () => {
  it("у GS8 II есть v2 с непроверенными пунктами и путём в папке «13»", () => {
    const o = compareFor("GAC", "GS8 II")!.options.filter((x) => x.kind === "ours");
    expect(o.length).toBeGreaterThan(0);
    for (const x of o) {
      expect(x.folder!.startsWith("13 ")).toBe(true);
      expect(x.notChecked!.length).toBeGreaterThan(0);
    }
  });
});
