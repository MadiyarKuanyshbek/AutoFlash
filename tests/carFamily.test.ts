import { describe, expect, it } from "vitest";
import { analyzeCar, identifyFamily, safeName } from "../src/core/carFamily";

describe("identifyFamily", () => {
  it("узнаёт четыре семейства по ro.product.device", () => {
    expect(identifyFamily({ "ro.product.device": "ac8x_demo" }).id).toBe("ac8x_demo");
    expect(identifyFamily({ "ro.product.device": "CBIHU12" }).id).toBe("cbihu12");
    expect(identifyFamily({ "ro.product.device": "spm8666p1_64_car" }).buildFolder).toBe("Changan CS55 Plus");
    expect(identifyFamily({ "ro.product.system.device": "spm8666p2_64_car" }).buildFolder).toBe("Changan Hunter Plus");
  });
  it("неизвестное устройство не получает готовой сборки", () => {
    const f = identifyFamily({ "ro.product.device": "mystery" });
    expect(f.id).toBe("unknown");
    expect(f.buildFolder).toBeNull();
  });
});

describe("analyzeCar", () => {
  it("находит китайский язык, чужой пояс и отсутствие приложений", () => {
    const f = analyzeCar({ "persist.sys.language": "zh", "persist.sys.country": "CN", "persist.sys.timezone": "Asia/Shanghai" }, ["com.android.settings"], { root: false });
    const ids = f.map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining(["lang", "tz", "rustore", "newpipe", "osmand", "noroot"]));
  });
  it("не предлагает лишнего, если всё уже есть", () => {
    const f = analyzeCar({ "persist.sys.locale": "ru-RU", "persist.sys.timezone": "Asia/Aqtobe" }, ["ru.vk.store", "org.schabi.newpipe", "net.osmand.plus"], { root: true });
    expect(f.filter((x) => x.level === "fix" || x.level === "add" || x.level === "warn")).toEqual([]);
  });
  it("не выдумывает язык, если свойств нет", () => {
    expect(analyzeCar({}, [], { root: true }).map((x) => x.id)).toContain("lang-unknown");
  });
});

describe("safeName", () => {
  it("убирает опасные символы", () => {
    expect(safeName("a/b\\c:d")).toBe("a_b_c_d");
    expect(safeName("")).toBe("unknown");
  });
});
