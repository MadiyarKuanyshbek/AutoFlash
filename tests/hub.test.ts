import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { providerStatuses, NOT_CONNECTED } from "../src/core/comm";
import { ecuDatabase, headUnitEcu, mergeEcus, profileFromScan, sanitizeProfiles } from "../src/core/profiles";
import type { VehicleScan } from "../src/core/scanner";
import { sanitizeData, vehicleTitle } from "../src/storage/model";

const require = createRequire(import.meta.url);
const wireless = require("../desktop/wireless.cjs");
const fwlib = require("../desktop/fwlib.cjs");
const analyzer = require("../desktop/analyzer.cjs");
const { safeName } = require("../desktop/library.cjs");
const { find7z } = require("../desktop/ghpackage.cjs");

const empty = { scan: [], adbDevices: "List of devices attached\n", interfaces: [], bluetooth: [], j2534: [] };

describe("слой связи", () => {
  it("без оборудования всюду Hardware Not Connected, симулятор помечен SIMULATED", () => {
    const p = providerStatuses(empty);
    for (const id of ["wifi", "bluetooth", "usb", "j2534"]) {
      const x = p.find((s) => s.id === id)!;
      expect(x.state).toBe("none");
      expect(x.message).toContain(NOT_CONNECTED);
    }
    expect(p.find((s) => s.id === "simulator")!.message).toContain("SIMULATED");
  });
  it("различает магнитолу по кабелю, по сети и неподключённую; J2534-драйвер не считается связью", () => {
    const p = providerStatuses({ ...empty, adbDevices: "List of devices attached\nABC12345\tdevice\n192.168.1.7:5555\tdevice\n", scan: [{ ip: "192.168.1.7", port: 5555 }, { ip: "192.168.1.9", port: 5555 }, { ip: "192.168.0.10", port: 35000 }], j2534: [{ name: "X", vendor: "Y" }] });
    const wifi = p.find((s) => s.id === "wifi")!;
    expect(wifi.devices.map((d) => d.id)).toEqual(["192.168.1.7:5555", "192.168.1.9:5555", "192.168.0.10:35000"]);
    expect(wifi.state).toBe("connected");
    expect(p.find((s) => s.id === "usb")!.devices.map((d) => d.id)).toEqual(["ABC12345"]);
    expect(p.find((s) => s.id === "j2534")!.state).toBe("none");
  });
});

describe("профили", () => {
  const scan = { scannedAt: 1, adapter: {}, vin: "LNBMDLAA0HU000001", mode09: {}, supportedPids: [], dtcs: [], warnings: [], simulated: true, ecus: [{ name: "Двигатель", txId: "7E0", rxId: "7E8", refused: 0, ident: { hardwareNumber: "HW1", softwareNumber: "SW1" } }] } as unknown as VehicleScan;
  it("профиль из симулятора помечен SIMULATED, название скана тоже", () => {
    const p = profileFromScan(scan);
    expect(p.simulated).toBe(true);
    expect(p.ecus[0].source).toBe("simulated");
    expect(ecuDatabase([p])[0].car).toContain("SIMULATED");
    expect(vehicleTitle(scan)).toContain("SIMULATED");
  });
  it("пустое прочитанное значение не стирает введённое", () => {
    const merged = mergeEcus([{ type: "Мультимедиа", hardwareNumber: "h", packageId: "p", source: "manual" }], [headUnitEcu({ "ro.build.display.id": "b1" })]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ hardwareNumber: "h", packageId: "p", softwareNumber: "b1" });
  });
  it("повреждённые записи не роняют приложение", () => {
    expect(sanitizeProfiles([null, 5, { id: "a", ecus: [null, { type: "x", source: "zzz" }] }])).toMatchObject([{ id: "a", ecus: [{ type: "x", source: "manual" }] }]);
    expect(sanitizeData({ profiles: "нет", diag: [{ text: 1 }] }).diag).toEqual([]);
  });
});

describe("подключение по Wi-Fi", () => {
  const ip = "2: wlan0: <UP>\n    inet 192.168.43.1/24 brd 192.168.43.255 scope global wlan0\n";
  it("включает режим по сети и подключается по адресу магнитолы", async () => {
    const calls: string[] = [];
    const adb = async (a: string[]) => (calls.push(a.join(" ")), { ok: true, out: a.includes("ip") ? ip : "connected to" });
    expect(await wireless.enableWifi(adb, "ABC12345", async () => {})).toEqual({ ok: true, address: "192.168.43.1:5555" });
    expect(calls).toContain("-s ABC12345 tcpip 5555");
  });
  it("без Wi-Fi у магнитолы режим не включается", async () => {
    const calls: string[] = [];
    const adb = async (a: string[]) => (calls.push(a.join(" ")), { ok: true, out: "1: lo:\n    inet 127.0.0.1/8 scope host lo\n" });
    expect((await wireless.enableWifi(adb, "ABC12345", async () => {})).ok).toBe(false);
    expect(calls.some((c) => c.includes("tcpip"))).toBe(false);
  });
  it("сопряжение: только локальный адрес и 6 цифр", async () => {
    const adb = async () => ({ ok: true, out: "Successfully paired to x" });
    expect((await wireless.pair(adb, "8.8.8.8:1000", "123456")).ok).toBe(false);
    expect((await wireless.pair(adb, "192.168.1.5:37000", "12")).ok).toBe(false);
    expect((await wireless.pair(adb, "192.168.1.5:37000", "123456")).ok).toBe(true);
  });
  it("сеть по Bluetooth помечается", () => {
    const x = wireless.interfaces({ "Сетевое подключение Bluetooth": [{ family: "IPv4", internal: false, address: "192.168.44.2" }], lo: [{ family: "IPv4", internal: true, address: "127.0.0.1" }] });
    expect(x).toEqual([{ name: "Сетевое подключение Bluetooth", address: "192.168.44.2", bluetooth: true }]);
  });
});

describe("каталог прошивок", () => {
  const dir = mkdtempSync(join(tmpdir(), "fw-"));
  const root = join(dir, "каталог с пробелом");
  const lib = fwlib.create({ root: () => root, analyzeDeep: analyzer.analyzeDeep, sha256File: analyzer.sha256File, find7z, safeName });
  const zipOf = (file: string, content: string) => {
    const { makeZip } = require("../desktop/zipwriter.cjs");
    writeFileSync(file, makeZip([{ name: "META-INF/com/android/metadata", data: Buffer.from(content) }]));
  };

  it("считает хеш, читает метаданные, не добавляет дубликат, замечает порчу", async () => {
    const src = join(dir, "update_v1.2.zip");
    zipOf(src, "pre-device=cbihu12\npost-build=x\n");
    const a = await lib.add(src);
    expect(a.ok).toBe(true);
    expect(a.item.sha256).toHaveLength(64);
    expect(a.item.version).toBe("1.2");
    expect((await lib.add(src)).duplicate).toBe(true);
    expect(lib.list()).toHaveLength(1);
    const stored = join(root, a.item.folder, a.item.name);
    writeFileSync(stored, Buffer.concat([readFileSync(stored), Buffer.from("x")]));
    const v = await lib.verify(a.item.id);
    expect(v.ok).toBe(false);
    expect(v.item.integrity.status).toBe("failed");
  });
  it("правка описания снимает прежние подтверждения; удаление идёт через корзину", async () => {
    const id = lib.list()[0].id;
    await lib.update(id, { confirm: { hardwareNumber: "h", softwareNumber: "s" } });
    expect(lib.list()[0].confirmed).toHaveLength(1);
    await lib.update(id, { target: { brand: "GAC", models: ["GS8 II"], hardwareNumbers: ["h"] } });
    expect(lib.list()[0].confirmed).toHaveLength(0);
    const trashed: string[] = [];
    await lib.remove(id, async (d: string) => (trashed.push(d), rmSync(d, { recursive: true })));
    expect(trashed).toHaveLength(1);
    expect(existsSync(trashed[0])).toBe(false);
    expect(lib.list()).toHaveLength(0);
  });
});
