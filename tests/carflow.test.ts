import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { beforeEach, describe, expect, it } from "vitest";

const flow = createRequire(import.meta.url)("../desktop/carflow.cjs");
const ours = createRequire(import.meta.url)("../desktop/ours.cjs");
const sha = (s: Buffer | string) => createHash("sha256").update(s).digest("hex");

/** Поддельная магнитола с двумя слотами: помнит записанные разделы. */
function car(over: { device?: string; slot?: string; bootctl?: boolean; root?: boolean; build?: string } = {}) {
  const st = { slot: 0, written: {} as Record<string, string>, pushed: Buffer.alloc(0), reboot: 0 };
  const parts = ["boot_a", "boot_b", "system_a", "system_b", "vendor_a", "vendor_b"];
  const adb = async (a: string[]) => {
    const j = a.join(" ");
    const ok = (out = "") => ({ ok: true, out });
    if (a[2] === "push") {
      st.pushed = fs.readFileSync(a[3]);
      return ok("1 file pushed");
    }
    if (a[2] === "reboot") {
      st.reboot++;
      return ok();
    }
    if (a[2] === "root") return ok("adbd cannot run as root in production builds");
    const c = a.slice(3).join(" ");
    if (c === "id" || c === "su -c id") return ok(over.root === false ? "uid=2000" : "uid=0(root)");
    if (c === "getprop") return ok(`[ro.product.device]: [${over.device ?? "spm8666p1_64_car"}]\n[ro.serialno]: [SN1]\n[ro.build.display.id]: [${over.build ?? "B1"}]\n[ro.build.ab_update]: [true]\n[ro.boot.slot_suffix]: [${over.slot ?? "_a"}]\n[ro.debuggable]: [1]\n`);
    if (c.startsWith("df")) return ok("Filesystem 1K-blocks Used Available Use% Mounted on\nx 100 1 99 1% /system\ny 90000000 1 80000000 1% /data\n");
    if (c.startsWith("ls /dev/block/by-name")) return ok(parts.join("\n"));
    if (c.startsWith("bootctl get")) return ok(over.bootctl === false ? "bootctl: not found" : String(st.slot));
    if (c.startsWith("bootctl set")) {
      st.slot = Number(c.split(" ").pop());
      return ok();
    }
    if (c.startsWith("blockdev")) return ok(String(1048576));
    if (c.startsWith("sha256sum")) return ok(sha(st.pushed) + "  x");
    const dd = /^dd if=\S+af_slot\.img of=\/dev\/block\/by-name\/(\w+)/.exec(c);
    if (dd) {
      st.written[dd[1]] = st.pushed.toString();
      return ok("1+0 records out");
    }
    const back = /^dd if=\/dev\/block\/by-name\/(\w+) /.exec(c);
    if (back) return ok(sha(st.written[back[1]] ?? "") + "  -");
    void j;
    return ok();
  };
  return { adb, st };
}

let dir = "";
const pause = async () => {};
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "af-flow-"));
  const images = { system: "system.img", vendor: "vendor.img", boot: "boot.img" };
  let sums = "";
  for (const f of Object.values(images)) {
    fs.writeFileSync(path.join(dir, f), "data-" + f);
    sums += `${sha("data-" + f)}  ${f}\n`;
  }
  fs.writeFileSync(path.join(dir, "SHA256SUMS.txt"), sums);
  fs.writeFileSync(path.join(dir, "СБОРКА.json"), JSON.stringify({ device: "spm8666p1_64_car", serialno: "SN1", build: "B1", images }));
});

describe("установка и откат", () => {
  it("пишет только в неактивный слот, system последним, и не переключает сам", async () => {
    const { adb, st } = car();
    const r = await flow.install(adb, "FAKE123456", dir, { confirm: true, pause });
    expect(r).toEqual({ ok: true, written: ["boot_b", "vendor_b", "system_b"] });
    expect(Object.keys(st.written)).toEqual(["boot_b", "vendor_b", "system_b"]);
    expect(st.slot).toBe(0);
    expect(st.reboot).toBe(0);
  });
  it("переключает на новую и возвращает старую", async () => {
    const { adb, st } = car();
    await flow.install(adb, "FAKE123456", dir, { confirm: true, pause });
    expect((await flow.switchTo(adb, "FAKE123456", dir, "new", { pause })).ok).toBe(true);
    expect(st.slot).toBe(1);
    expect((await flow.switchTo(adb, "FAKE123456", dir, "old", { pause })).ok).toBe(true);
    expect(st.slot).toBe(0);
    expect(st.reboot).toBe(2);
  });
  it.each([
    ["другая модель", { device: "cbihu12" }, /cbihu12/],
    ["прошивка обновилась", { build: "B2" }, /изменилась/],
    ["нет bootctl", { bootctl: false }, /bootctl/],
    ["нет root", { root: false }, /root/],
  ])("отказывается писать: %s", async (_n, over, re) => {
    const { adb, st } = car(over);
    const r = await flow.install(adb, "FAKE123456", dir, { confirm: true, pause });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(re);
    expect(st.written).toEqual({});
  });
  it("отказывается, если файл сборки изменили", async () => {
    fs.writeFileSync(path.join(dir, "system.img"), "other");
    const { adb, st } = car();
    expect((await flow.install(adb, "FAKE123456", dir, { confirm: true, pause })).ok).toBe(false);
    expect(st.written).toEqual({});
  });
  it("без подтверждения и без записи переключать нечего", async () => {
    const { adb } = car();
    expect((await flow.install(adb, "FAKE123456", dir, {})).ok).toBe(false);
    expect((await flow.switchTo(adb, "FAKE123456", dir, "old", { pause })).error).toMatch(/ещё не записана/);
  });
  it("сборку из копии нельзя записать в чужую модель и через обычную кнопку", () => {
    const img = path.join(dir, "system.img");
    expect(ours.compatible(img, "spm8666p1_64_car").ok).toBe(true);
    expect(ours.compatible(img, "cbihu12").ok).toBe(false);
  });
});
