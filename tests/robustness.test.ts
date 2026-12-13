// Нестандартные входы: мусор, пустота, огромные строки, юникод, управляющие символы, «ядовитые» ключи.
// Разборщики данных от адаптера, магнитолы и файлов не должны падать: максимум вернуть «не удалось».
import { describe, expect, it } from "vitest";
import { parseResponseLines, parseKLineLines } from "../src/core/elm327";
import { parseDevices, parsePackages, parseProps, parseAddress, validPackageName, explainAdbError } from "../src/core/adb";
import { cleanVin, looksLikeVin, decodeVinOffline, modelYearFromVin } from "../src/core/vin";
import { hexToBytes, bytesToHex, base64Decode, base64Encode, bytesToAscii, asciiToBytes } from "../src/core/hex";
import { parsePackage, compareVersions, computeKey } from "../src/core/package";
import { parseSnapshot } from "../src/core/sync";
import { describeDtc } from "../src/core/dtc";
import { decodeDtcPair, decodeMonitorStatus } from "../src/core/obd";
import { identifyFamily, analyzeCar, safeName } from "../src/core/carFamily";

let seed = 12345;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const randStr = (n: number, alphabet?: string) => {
  let s = "";
  for (let i = 0; i < n; i++) s += alphabet ? alphabet[Math.floor(rnd() * alphabet.length)] : String.fromCharCode(Math.floor(rnd() * 0x2fff));
  return s;
};

const NASTY: string[] = [
  "", " ", "\n", "\r\n\r\n", "\0", "\0\0\0", "null", "undefined", "NaN", "-1", "0", "[]", "{}", "<script>alert(1)</script>",
  "../../../etc/passwd", "..\\..\\Windows\\System32", "C:\\con", "NUL", "a".repeat(100_000), "7".repeat(20_000), "🚗".repeat(5000),
  "\u202e\u0000\uffff", "__proto__", "constructor", "SEARCHING...", "UNABLE TO CONNECT", "NO DATA", "?", ">", "41 0C", "7E8 03 41 0C",
  "7E8 10 14 49 02 01 57 56 57", "WVWZZZ1JZXW000001", "1HGCM82633A004352", "ABCDEFGHIJKLMNOPQ", "IOQ" + "0".repeat(14),
  "List of devices attached\n\toffline\nemulator-5554\tdevice\n*daemon*\n\t\t\n", "package:", "package:\n\npackage:a b c",
  "[ro.product.model]: [", "[]: []", "[__proto__]: [x]", "192.168.0.1:5555", "999.999.999.999:99999", "::1", "host:", ":5555", "1.2.3",
];
const garbageLists = (): string[][] => [
  [], [""], NASTY, [NASTY[20]], Array.from({ length: 500 }, () => randStr(40, "0123456789ABCDEF ")), Array.from({ length: 200 }, () => randStr(30)),
];

describe("разбор данных не падает на мусоре", () => {
  it("ответы ELM327 и K-Line", () => {
    for (const lines of garbageLists()) {
      expect(() => parseResponseLines(lines)).not.toThrow();
      expect(() => parseKLineLines(lines)).not.toThrow();
    }
  });

  it("вывод adb", () => {
    for (const s of NASTY) {
      expect(() => parseDevices(s)).not.toThrow();
      expect(() => parsePackages(s)).not.toThrow();
      expect(() => parseProps(s)).not.toThrow();
      expect(() => parseAddress(s)).not.toThrow();
      expect(() => validPackageName(s)).not.toThrow();
      expect(() => explainAdbError(s)).not.toThrow();
    }
    for (let i = 0; i < 300; i++) {
      const s = randStr(Math.floor(rnd() * 400));
      expect(() => parseDevices(s)).not.toThrow();
      expect(() => parseProps(s)).not.toThrow();
      expect(() => parsePackages(s)).not.toThrow();
    }
  });

  it("свойства магнитолы с ядовитыми ключами не портят Object.prototype", () => {
    parseProps("[__proto__]: [x]\n[constructor]: [y]\n[prototype]: [z]", ["__proto__", "constructor", "prototype"]);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("VIN", () => {
    for (const s of NASTY) {
      expect(() => cleanVin(s)).not.toThrow();
      expect(() => looksLikeVin(s)).not.toThrow();
      expect(() => decodeVinOffline(s)).not.toThrow();
      expect(() => modelYearFromVin(s)).not.toThrow();
    }
    expect(looksLikeVin("")).toBe(false);
    // I, O, Q в настоящем VIN не бывает, но опечатку «O вместо 0» принимаем; контрольная цифра её не пропустит
    expect(decodeVinOffline("IOQ" + "0".repeat(14)).checkDigitOk).not.toBe(true);
  });

  it("hex и base64", () => {
    for (const s of NASTY) {
      expect(() => hexToBytes(s)).not.toThrow();
      expect(() => base64Decode(s)).not.toThrow();
      expect(() => asciiToBytes(s)).not.toThrow();
    }
    for (let i = 0; i < 200; i++) {
      const b = Array.from({ length: Math.floor(rnd() * 300) }, () => Math.floor(rnd() * 256));
      expect(base64Decode(base64Encode(b))).toEqual(b);
      expect(hexToBytes(bytesToHex(b))).toEqual(b);
      expect(() => bytesToAscii(b)).not.toThrow();
    }
  });

  it("пакеты прошивки: чужой JSON не падает и не принимается", () => {
    const junk: unknown[] = [null, undefined, 0, "", "x", [], {}, { format: "autoflash-package" }, { format: "autoflash-package", target: {}, segments: "no" },
      { format: "autoflash-package", target: null, segments: [] }, { __proto__: { format: "autoflash-package" } }, JSON.parse('{"__proto__":{"a":1},"segments":[{"data":5}]}'),
      { format: "autoflash-package", formatVersion: 1, target: {}, segments: [{ address: -1, data: "!!!", sha256: 1 }] }, 42n as unknown, () => 1];
    for (const j of junk) expect(() => parsePackage(j)).not.toThrow();
    for (const j of junk) expect((parsePackage(j) as { ok?: boolean }).ok === true).toBe(false);
  });

  it("версии и ключи безопасности", () => {
    for (const a of NASTY) for (const b of ["1.0", "", "v2", "1.0.0-beta", a]) expect(() => compareVersions(a, b)).not.toThrow();
    expect(compareVersions("1.2.3", "1.2.3")).toBe(0);
    expect(compareVersions("1.10.0", "1.9.0")).toBeGreaterThan(0);
    for (const seedBytes of [[], [0], [255, 255, 255, 255], Array(4096).fill(1)]) {
      expect(() => computeKey({ algorithm: "no-such" } as never, seedBytes)).not.toThrow();
    }
  });

  it("снимок синхронизации", () => {
    for (const j of [null, undefined, 1, "x", [], {}, { v: 1 }, { cars: "x" }, { cars: [null, 1, {}] }, JSON.parse('{"__proto__":{"x":1}}')]) {
      expect(() => parseSnapshot(j)).not.toThrow();
    }
  });

  it("коды ошибок и мониторы", () => {
    for (const s of NASTY) expect(() => describeDtc(s)).not.toThrow();
    for (const a of [-1, 0, 255, 256, 1e9, NaN]) for (const b of [-1, 0, 255, 300, NaN]) expect(() => decodeDtcPair(a, b)).not.toThrow();
    expect(decodeDtcPair(0x01, 0x00)).toBe("P0100");
    for (const arr of [[], [1], [255, 255, 255, 255], [NaN, 1, 2, 3]]) expect(() => decodeMonitorStatus(arr)).not.toThrow();
  });

  it("определение семейства магнитолы и имена папок", () => {
    for (const s of NASTY) {
      expect(() => identifyFamily({ "ro.product.device": s, "ro.product.model": s, "ro.build.fingerprint": s })).not.toThrow();
      expect(() => analyzeCar({ "ro.product.device": s }, [s, "a.b.c"], { root: false })).not.toThrow();
      const n = safeName(s);
      expect(n).not.toMatch(/[\\/:*?"<>|\0]/);
      expect(n.startsWith(".")).toBe(false); // «.» и «..» как имя папки выводят за пределы корня
    }
    expect(safeName("..")).toBe("unknown");
    expect(safeName(".")).toBe("unknown");
    expect(() => identifyFamily({})).not.toThrow();
    expect(() => analyzeCar({}, [], { root: true })).not.toThrow();
  });
});
