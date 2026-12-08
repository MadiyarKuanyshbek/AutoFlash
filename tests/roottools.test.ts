import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const rt = require("../desktop/roottools.cjs");

const np = async () => {};
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

/** Простая модель магнитолы: умеет ровно те команды, что использует roottools. */
function fakeDevice(opts: { root?: boolean; debuggable?: boolean; slot?: string; ab?: boolean; freeDataKb?: number; corrupt?: boolean; partSize?: number; roProps?: boolean; latin?: boolean } = {}) {
  const st = { dump: {} as Record<string, string>, ime: undefined as string | undefined, root: false, canRoot: opts.root ?? true, files: {} as Record<string, string>, parts: {} as Record<string, string>, sizes: {} as Record<string, number>, log: [] as string[], activeSlot: opts.slot ?? "_a" };
  const props: Record<string, string> = {
    "ro.build.display.id": "full_ac8x_demo-userdebug 9 PI test-keys",
    "ro.build.type": "userdebug",
    "ro.build.tags": "test-keys",
    "ro.debuggable": opts.debuggable === false ? "0" : "1",
    "ro.build.ab_update": opts.ab === false ? "false" : "true",
    "ro.product.model": "ac8x_demo",
  };
  if (opts.ab !== false) props["ro.boot.slot_suffix"] = opts.slot ?? "_a";
  const adb = async (args: string[]) => {
    const cmd = args.includes("shell") ? args[args.indexOf("shell") + 1] : args.join(" ");
    st.log.push(args.slice(2).join(" "));
    const out = (s: string, ok = true) => ({ ok, out: s });
    if (args[2] === "root") {
      if (st.canRoot) {
        st.root = true;
        return out("restarting adbd as root\n");
      }
      return out("adbd cannot run as root in production builds\n");
    }
    if (args[2] === "disable-verity") return out("Verity already disabled\n");
    if (args[2] === "remount") return out("remount succeeded\n");
    if (args[2] === "push") {
      const data = require("node:fs").readFileSync(args[3]);
      st.files[args[4]] = opts.corrupt ? "bad" : sha(data);
      st.sizes[args[4]] = data.length;
      return out("1 file pushed, 0 skipped. 10 MB/s (1 bytes in 0.1s)\n");
    }
    if (args[2] === "pull") {
      require("node:fs").writeFileSync(args[4], st.dump[args[3]] !== undefined ? (opts.corrupt ? "bad" : st.dump[args[3]]) : "orig");
      return out("1 file pulled\n");
    }
    if (cmd === "id") return out(st.root ? "uid=0(root) gid=0(root)\n" : "uid=2000(shell)\n");
    if (cmd === "su -c id") return out("su: not found\n", false);
    if (cmd === "ime list -s") return out(opts.latin === false ? "com.sohu.inputmethod.pinyin/.PinyinIME\n" : "com.sohu.inputmethod.pinyin/.PinyinIME\ncom.android.inputmethod.latin/.LatinIME\n");
    if (cmd.startsWith("ime set ")) {
      st.ime = cmd.slice(8);
      return out("Input method " + st.ime + " selected\n");
    }
    if (cmd.startsWith("ime enable ")) return out("");
    if (cmd === "settings get secure default_input_method") return out((st.ime ?? "com.sohu.inputmethod.pinyin/.PinyinIME") + "\n");
    if (cmd.startsWith("setprop ")) {
      const [, k, v] = cmd.split(" ");
      if (!opts.roProps) props[k] = v;
      return out("");
    }
    if (cmd.startsWith("getprop ")) return out((props[cmd.slice(8)] ?? "") + "\n");
    if (cmd === "getprop") return out(Object.entries(props).map(([k, v]) => `[${k}]: [${v}]`).join("\n"));
    if (cmd.startsWith("df -k")) return out(`Filesystem 1K-blocks Used Available Use% Mounted on\n/dev/x 2000000 1800000 200000 90% /system\n/dev/y 8000000 1000000 ${opts.freeDataKb ?? 7000000} 12% /data\n`);
    if (cmd.startsWith("ls /dev/block/by-name")) return out("boot_a\nboot_b\nsystem_a\nsystem_b\nvendor_a\nvendor_b\n");
    if (cmd.startsWith("mount | grep")) return out("/dev/block/dm-0 /system ext4 rw,seclabel 0 0\n");
    if (cmd.startsWith("sha256sum ")) {
      const p = cmd.slice(10).trim();
      return out(st.files[p] ? `${st.files[p]}  ${p}\n` : "No such file\n");
    }
    if (cmd.startsWith("test -e ")) return out(st.files[cmd.split(" ")[2]] ? "YES\n" : "");
    if (cmd.startsWith("mkdir -p") && cmd.includes("&& cp ")) {
      const m = cmd.match(/cp (\S+) (\S+) &&/)!;
      st.files[m[2]] = st.files[m[1]];
      return out("");
    }
    if (cmd.startsWith("rm -f")) return out("");
    if (cmd.startsWith("blockdev --getsize64")) return out(String(opts.partSize ?? 2147483648) + "\n");
    if (cmd.startsWith("dd if=/data/local/tmp")) {
      const tgt = cmd.match(/of=(\S+)/)![1];
      st.parts[tgt] = st.files["/data/local/tmp/af_slot.img"];
      return out("512+0 records in\n512+0 records out\n");
    }
    if (cmd.startsWith("dd if=/dev/block/by-name/") && cmd.includes("of=/data/local/tmp/af_dump_")) {
      const tgt = cmd.match(/of=(\S+)/)![1];
      st.dump[tgt] = "SYSTEM-IMAGE-BYTES";
      st.files[tgt] = sha(Buffer.from("SYSTEM-IMAGE-BYTES"));
      st.sizes[tgt] = 18;
      return out("");
    }
    if (cmd.startsWith("stat -c %s ")) return out(String(st.sizes[cmd.slice(11).trim()] ?? 0) + "\n");
    if (cmd.startsWith("dd if=/dev/block")) {
      const src = cmd.match(/if=(\S+)/)![1];
      return out((st.parts[src] ?? "x") + "  -\n");
    }
    if (cmd.startsWith("bootctl set-active-boot-slot")) {
      st.activeSlot = cmd.endsWith("1") ? "_b" : "_a";
      return out("");
    }
    if (cmd === "bootctl get-current-slot") return out(st.activeSlot === "_b" ? "1\n" : "0\n");
    return out("");
  };
  return { st, adb };
}

function tmpFile(name: string, text: string) {
  const d = mkdtempSync(join(tmpdir(), "rt-"));
  const f = join(d, name);
  writeFileSync(f, text);
  return f;
}

describe("разбор вывода магнитолы", () => {
  it("getprop, df, by-name", () => {
    expect(rt.parseProps("[ro.build.type]: [userdebug]\n[x.y]: []\n")).toEqual({ "ro.build.type": "userdebug", "x.y": "" });
    expect(rt.parseDf("Filesystem 1K-blocks Used Available Use% Mounted on\n/dev/a 100 40 60 40% /data\n")["/data"]).toEqual({ totalKb: 100, usedKb: 40, freeKb: 60 });
    expect(rt.parseByName("boot_a\nsystem_b\ntotal 0\n")).toEqual(["boot_a", "system_b"]);
  });
});

describe("проверка возможностей (probe)", () => {
  it("отладочная A/B магнитола: root есть, запись в неактивный слот возможна", async () => {
    const d = fakeDevice();
    const r = await rt.probe(d.adb, "192.168.1.50:5555", { pause: async () => {} });
    expect(r.root).toBe(true);
    expect(r.slot).toBe("_a");
    expect(r.otherSlot).toBe("_b");
    expect(r.canWriteSystem).toBe(true);
    expect(r.canFlashSlot).toBe(true);
  });
  it("без root прямо говорит об этом и отключает запись", async () => {
    const d = fakeDevice({ root: false });
    const r = await rt.probe(d.adb, "192.168.1.50:5555", { pause: async () => {} });
    expect(r.root).toBe(false);
    expect(r.canFlashSlot).toBe(false);
    expect(r.notes.join(" ")).toMatch(/root/i);
  });
  it("без слотов A/B запись образа недоступна", async () => {
    const d = fakeDevice({ ab: false });
    const r = await rt.probe(d.adb, "192.168.1.50:5555", { pause: async () => {} });
    expect(r.canFlashSlot).toBe(false);
  });
  it("плохой адрес отвергается", async () => {
    const r = await rt.probe(async () => ({ ok: true, out: "" }), "rm -rf /");
    expect(r.ok).toBe(false);
  });
});

describe("запись файла в /system", () => {
  it("записывает, сверяет хеш и сохраняет оригинал", async () => {
    const d = fakeDevice();
    d.st.files["/system/app/X/X.apk"] = "old";
    const f = tmpFile("X.apk", "новое содержимое");
    const back = join(tmpdir(), "rt-back", "X.apk");
    const r = await rt.pushSystemFile(d.adb, "192.168.1.50:5555", { local: f, remote: "/system/app/X/X.apk", backupLocal: back });
    expect(r.ok).toBe(true);
    expect(r.replacedExisting).toBe(true);
    expect(r.backup).toBe(back);
    expect(d.st.files["/system/app/X/X.apk"]).toBe(sha(Buffer.from("новое содержимое")));
  });
  it("отказывает вне /system и при несовпадении хеша", async () => {
    const d = fakeDevice({ corrupt: true });
    const f = tmpFile("a.bin", "1");
    expect((await rt.pushSystemFile(d.adb, "192.168.1.50:5555", { local: f, remote: "/data/x" })).ok).toBe(false);
    expect((await rt.pushSystemFile(d.adb, "192.168.1.50:5555", { local: f, remote: "/system/../x" })).ok).toBe(false);
    const r = await rt.pushSystemFile(d.adb, "192.168.1.50:5555", { local: f, remote: "/system/app/A/a.apk" });
    expect(r.ok).toBe(false);
    expect(d.st.files["/system/app/A/a.apk"]).toBeUndefined();
  });
});

describe("remount", () => {
  it("включает запись", async () => {
    const d = fakeDevice();
    const r = await rt.remountSystem(d.adb, "192.168.1.50:5555", { pause: np });
    expect(r.ok).toBe(true);
    expect(r.rw).toBe(true);
  });
  it("без root не пытается", async () => {
    const d = fakeDevice({ root: false });
    expect((await rt.remountSystem(d.adb, "192.168.1.50:5555", { pause: np })).ok).toBe(false);
  });
});

describe("запись образа в неактивный слот", () => {
  it("без подтверждения ничего не делает", async () => {
    const d = fakeDevice();
    const f = tmpFile("system_b.img", "образ");
    const r = await rt.flashInactiveSlot(d.adb, "192.168.1.50:5555", { image: f, confirm: false, pause: np });
    expect(r.ok).toBe(false);
    expect(d.st.log.some((l: string) => l.startsWith("dd "))).toBe(false);
  });
  it("пишет в system_b при активном _a, проверяет чтением и не переключает слот сам", async () => {
    const d = fakeDevice();
    const f = tmpFile("system_b.img", "образ");
    const r = await rt.flashInactiveSlot(d.adb, "192.168.1.50:5555", { image: f, confirm: true, pause: np });
    expect(r.ok).toBe(true);
    expect(r.written).toBe("system_b");
    expect(d.st.parts["/dev/block/by-name/system_b"]).toBe(sha(Buffer.from("образ")));
    expect(d.st.parts["/dev/block/by-name/system_a"]).toBeUndefined();
    expect(d.st.activeSlot).toBe("_a");
  });
  it("при активном _b пишет в system_a", async () => {
    const d = fakeDevice({ slot: "_b" });
    const f = tmpFile("system_a.img", "x");
    const r = await rt.flashInactiveSlot(d.adb, "192.168.1.50:5555", { image: f, confirm: true, pause: np });
    expect(r.written).toBe("system_a");
  });
  it("отказывает, если раздел меньше образа или нет места в /data", async () => {
    const f = tmpFile("big.img", "0123456789");
    expect((await rt.flashInactiveSlot(fakeDevice({ partSize: 5 }).adb, "192.168.1.50:5555", { image: f, confirm: true, pause: np })).ok).toBe(false);
    expect((await rt.flashInactiveSlot(fakeDevice({ freeDataKb: 10 }).adb, "192.168.1.50:5555", { image: f, confirm: true, pause: np })).ok).toBe(false);
  });
  it("не пишет без root", async () => {
    const d = fakeDevice({ root: false });
    const f = tmpFile("a.img", "x");
    const r = await rt.flashInactiveSlot(d.adb, "192.168.1.50:5555", { image: f, confirm: true, pause: np });
    expect(r.ok).toBe(false);
    expect(d.st.log.some((l: string) => l.startsWith("dd "))).toBe(false);
  });
  it("переключение слота и откат", async () => {
    const d = fakeDevice();
    expect((await rt.setActiveSlot(d.adb, "192.168.1.50:5555", 1, { pause: np })).ok).toBe(true);
    expect(d.st.activeSlot).toBe("_b");
    expect((await rt.setActiveSlot(d.adb, "192.168.1.50:5555", 0, { pause: np })).ok).toBe(true);
    expect(d.st.activeSlot).toBe("_a");
    expect((await rt.setActiveSlot(d.adb, "192.168.1.50:5555", 5 as never, { pause: np })).ok).toBe(false);
  });
});

describe("язык и время на работающей магнитоле", () => {
  it("пишет ru-RU и Asia/Aqtobe (UTC+5) и читает обратно", async () => {
    const d = fakeDevice();
    const r = await rt.applyRegional(d.adb, "192.168.1.50:5555", {}, { pause: np });
    expect(r.ok).toBe(true);
    expect(r.got).toEqual({ locale: "ru-RU", timezone: "Asia/Aqtobe" });
    expect(d.st.log.some((l: string) => l.includes("auto_time_zone 0"))).toBe(true);
  });
  it("выбирает стандартную клавиатуру с русской раскладкой, если она есть, и не падает, если её нет", async () => {
    const d = fakeDevice();
    const r = await rt.applyRegional(d.adb, "192.168.1.50:5555", {}, { pause: np });
    expect(r.keyboard).toBe(true);
    expect(d.st.ime).toBe("com.android.inputmethod.latin/.LatinIME");
    const r2 = await rt.applyRegional(fakeDevice({ latin: false }).adb, "192.168.1.50:5555", {}, { pause: np });
    expect(r2.ok).toBe(true);
    expect(r2.keyboard).toBe(false);
  });
  it("отказывает без root, с чужими символами и если свойства не приняты", async () => {
    expect((await rt.applyRegional(fakeDevice({ root: false }).adb, "192.168.1.50:5555", {}, { pause: np })).ok).toBe(false);
    expect((await rt.applyRegional(fakeDevice().adb, "192.168.1.50:5555", { timezone: "Asia/X; rm -rf /" }, { pause: np })).ok).toBe(false);
    expect((await rt.applyRegional(fakeDevice().adb, "192.168.1.50:5555", { locale: "ru_RU" }, { pause: np })).ok).toBe(false);
    expect((await rt.applyRegional(fakeDevice({ roProps: true }).adb, "192.168.1.50:5555", {}, { pause: np })).ok).toBe(false);
  });
});

describe("навигация Казахстан (OsmAnd + карта)", () => {
  const nk = require("../desktop/navkz.cjs");
  function pkgDir(sums = true, badHash = false) {
    const d = mkdtempSync(join(tmpdir(), "nk-"));
    writeFileSync(join(d, "OsmAnd.apk"), "apk-bytes");
    writeFileSync(join(d, "Kazakhstan_asia_2.obf"), "map-bytes-0123456789");
    if (sums) writeFileSync(join(d, "SHA256SUMS.txt"), `${badHash ? "0".repeat(64) : sha(Buffer.from("apk-bytes"))} *OsmAnd.apk\n${sha(Buffer.from("map-bytes-0123456789"))} *Kazakhstan_asia_2.obf\n`);
    return d;
  }
  function navDevice(opts: { sizeWrong?: boolean; installFail?: boolean; freeKb?: number } = {}) {
    const files: Record<string, string> = {};
    const log: string[] = [];
    const adb = async (args: string[]) => {
      const cmd = args.includes("shell") ? args[args.indexOf("shell") + 1] : args.slice(2).join(" ");
      log.push(cmd);
      const out = (s: string, ok = true) => ({ ok, out: s });
      if (args[2] === "install") return out(opts.installFail ? "Failure [INSTALL_FAILED_OLDER_SDK]" : "Success\n");
      if (args[2] === "push") {
        const data = require("node:fs").readFileSync(args[3]);
        files[args[4]] = opts.sizeWrong ? "x" : data.toString();
        return out("1 file pushed, 0 skipped.");
      }
      if (cmd.startsWith("df -k")) return out(`Filesystem 1K-blocks Used Available Use% Mounted on\n/dev/fuse 100 1 ${opts.freeKb ?? 9000000} 1% /sdcard\n`);
      if (cmd.startsWith("stat -c %s ")) {
        const f = files[cmd.slice(11).trim()];
        return out(f === undefined ? "No such file\n" : String(Buffer.byteLength(f)) + "\n");
      }
      if (cmd.startsWith("sha256sum ")) {
        const p = cmd.slice(10).trim();
        return out(files[p] !== undefined ? `${sha(Buffer.from(files[p]))}  ${p}\n` : "No such file\n");
      }
      if (cmd.startsWith("mv ")) {
        const [, a, b] = cmd.split(" ");
        files[b] = files[a];
        delete files[a];
        return out("");
      }
      return out("");
    };
    return { adb, files, log };
  }
  it("ставит приложение и карту, сверяет размер и хеш на магнитоле", async () => {
    const d = navDevice();
    const r = await nk.installNavKz(d.adb, "192.168.1.50:5555", { dir: pkgDir() });
    expect(r.ok).toBe(true);
    expect(r.verifiedOnDevice).toBe(true);
    expect(Object.keys(d.files)).toEqual(["/sdcard/Android/data/net.osmand.plus/files/Kazakhstan_asia_2.obf"]);
  });
  it("не ставит без SHA256SUMS и при испорченном файле", async () => {
    const d = navDevice();
    expect((await nk.installNavKz(d.adb, "192.168.1.50:5555", { dir: pkgDir(false) })).ok).toBe(false);
    expect((await nk.installNavKz(d.adb, "192.168.1.50:5555", { dir: pkgDir(true, true) })).ok).toBe(false);
    expect(d.log.some((l: string) => l.startsWith("install"))).toBe(false);
  });
  it("останавливается при нехватке места, ошибке установки и неверном размере карты", async () => {
    expect((await nk.installNavKz(navDevice({ freeKb: 100 }).adb, "192.168.1.50:5555", { dir: pkgDir() })).ok).toBe(false);
    expect((await nk.installNavKz(navDevice({ installFail: true }).adb, "192.168.1.50:5555", { dir: pkgDir() })).ok).toBe(false);
    const bad = navDevice({ sizeWrong: true });
    const r = await nk.installNavKz(bad.adb, "192.168.1.50:5555", { dir: pkgDir() });
    expect(r.ok).toBe(false);
    expect(r.appInstalled).toBe(true);
    expect(Object.keys(bad.files).some((k) => k.includes("/files/"))).toBe(false);
  });
  it("плохой адрес и пустая папка", async () => {
    expect((await nk.installNavKz(navDevice().adb, "x; rm", { dir: pkgDir() })).ok).toBe(false);
    expect((await nk.installNavKz(navDevice().adb, "192.168.1.50:5555", { dir: null })).ok).toBe(false);
  });
});

describe("снятие образа раздела с магнитолы", () => {
  it("копирует раздел, переносит на компьютер и сверяет хеш на обеих сторонах", async () => {
    const d = fakeDevice({ partSize: 18 });
    const out = mkdtempSync(join(tmpdir(), "dump-"));
    const r = await rt.dumpPartition(d.adb, "192.168.1.50:5555", { name: "system", outDir: out, pause: np });
    expect(r.error).toBeUndefined();
    expect(r.ok).toBe(true);
    expect(r.partition).toBe("system_a");
    expect(r.bytes).toBe(18);
    expect(readFileSync(r.file, "utf8")).toBe("SYSTEM-IMAGE-BYTES");
    expect(readFileSync(join(out, "system_a.sha256"), "utf8")).toContain(r.sha256);
    expect(d.st.log.some((l: string) => l.includes("rm -f /data/local/tmp/af_dump_"))).toBe(true);
  });
  it("не снимает без root, с чужим именем и с повреждённой передачей (файл удаляется)", async () => {
    const out = mkdtempSync(join(tmpdir(), "dump-"));
    expect((await rt.dumpPartition(fakeDevice({ root: false }).adb, "192.168.1.50:5555", { name: "system", outDir: out, pause: np })).ok).toBe(false);
    expect((await rt.dumpPartition(fakeDevice().adb, "192.168.1.50:5555", { name: "system; rm -rf /", outDir: out, pause: np })).ok).toBe(false);
    expect((await rt.dumpPartition(fakeDevice().adb, "192.168.1.50:5555", { name: "nosuch", outDir: out, pause: np })).ok).toBe(false);
    const bad = await rt.dumpPartition(fakeDevice({ partSize: 18, corrupt: true }).adb, "192.168.1.50:5555", { name: "system", outDir: out, pause: np });
    expect(bad.ok).toBe(false);
    expect(existsSync(join(out, "system_a.img"))).toBe(false);
  });
});

describe("раздел по имени образа", () => {
  it("определяет system, vendor и boot и не путает чужие имена", () => {
    expect(rt.guessBase("C:/x/Changan CS55 Plus — образ system — v5.9.bin")).toBe("system");
    expect(rt.guessBase("D:/a/vendor.img")).toBe("vendor");
    expect(rt.guessBase("boot_a.img")).toBe("boot");
    expect(rt.guessBase("bootloader-system-image.bin")).toBe("system");
    expect(rt.guessBase("photo.png")).toBeNull();
  });
});
