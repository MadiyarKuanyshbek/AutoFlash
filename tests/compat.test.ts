import { describe, expect, it } from "vitest";
import { evaluate, reportText, type FirmwareTarget, type VehicleIdentity } from "../src/core/compat";

const car: VehicleIdentity = { brand: "GAC", model: "GS8 II", year: 2023, ecuType: "Мультимедиа", hardwareNumber: "cbihu12", softwareNumber: "QKQ1.230101" };
const target: FirmwareTarget = { brand: "GAC", models: ["GS8 II"], yearFrom: 2022, yearTo: 2025, ecuType: "Мультимедиа", hardwareNumbers: ["cbihu12"], softwareNumbers: ["QKQ1.230101"] };

describe("движок совместимости", () => {
  it("совпадения марки и модели недостаточно", () => {
    expect(evaluate(car, { brand: "GAC", models: ["GS8 II"] }).status).toBe("insufficient");
    expect(evaluate({ brand: "GAC", model: "GS8 II" }, target).status).toBe("insufficient");
  });
  it("любое расхождение — не подходит, даже если номера совпали", () => {
    expect(evaluate({ ...car, year: 2019 }, target).status).toBe("incompatible");
    expect(evaluate({ ...car, model: "GS8" }, target).status).toBe("incompatible");
    expect(evaluate({ ...car, hardwareNumber: "ac8x_demo" }, target).status).toBe("incompatible");
    expect(evaluate({ ...car, market: "KZ" }, { ...target, markets: ["CN"] }).status).toBe("incompatible");
    expect(evaluate(car, target, { integrityFailed: true }).status).toBe("incompatible");
  });
  it("номера сравниваются без пробелов и регистра", () => {
    expect(evaluate({ ...car, hardwareNumber: "CBIHU-12" }, target).status).toBe("not_verified");
  });
  it("совпал один из номеров, остальное неизвестно — возможно подходит", () => {
    expect(evaluate(car, { softwareNumbers: ["QKQ1.230101"] }).status).toBe("potential");
  });
  it("проверено только после вашего подтверждения именно этих номеров", () => {
    expect(evaluate(car, target).status).toBe("not_verified");
    expect(evaluate(car, target, { confirmations: [{ hardwareNumber: "cbihu12", softwareNumber: "OTHER", at: 1 }] }).status).toBe("not_verified");
    expect(evaluate(car, target, { confirmations: [{ hardwareNumber: "cbihu12", softwareNumber: "QKQ1.230101", at: 1 }] }).status).toBe("verified");
  });
  it("тестовые данные никогда не дают «проверено»", () => {
    const r = evaluate({ ...car, simulated: true }, target, { confirmations: [{ hardwareNumber: "cbihu12", softwareNumber: "QKQ1.230101", at: 1 }] });
    expect(r.status).toBe("not_verified");
    expect(reportText("x", { ...car, simulated: true }, r)).toContain("SIMULATED");
  });
});
