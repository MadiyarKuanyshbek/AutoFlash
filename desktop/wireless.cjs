// Беспроводное подключение магнитолы: включить ADB по Wi-Fi после одного подключения кабелем и сопряжение Android 11+.
// Ничего в прошивке не меняется: после перезагрузки магнитолы режим «по Wi-Fi» выключается сам.
const os = require("os");

const privateIp = (ip) => {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip));
  if (!m || m.slice(1).some((n) => +n > 255)) return false;
  return +m[1] === 10 || (+m[1] === 192 && +m[2] === 168) || (+m[1] === 172 && +m[2] >= 16 && +m[2] <= 31) || (+m[1] === 169 && +m[2] === 254);
};

/** Сетевые подключения компьютера; сеть по Bluetooth (PAN) помечается отдельно. */
function interfaces(all = os.networkInterfaces()) {
  const out = [];
  for (const [name, list] of Object.entries(all))
    for (const i of list || []) if (i.family === "IPv4" && !i.internal && privateIp(i.address)) out.push({ name, address: i.address, bluetooth: /bluetooth/i.test(name) });
  return out;
}

async function enableWifi(runAdb, serial, pause = (ms) => new Promise((r) => setTimeout(r, ms))) {
  if (!/^[A-Za-z0-9]{6,32}$/.test(String(serial))) return { ok: false, error: "Сначала подключите магнитолу кабелем USB" };
  // wlan0 обычно клиент сети, ap0/swlan0 — если магнитола сама раздаёт Wi-Fi.
  const r = await runAdb(["-s", serial, "shell", "ip", "-f", "inet", "addr", "show"], 15000);
  const found = [];
  let dev = "";
  for (const line of String(r.out).split(/\r?\n/)) {
    const head = /^\d+:\s+([\w.\-]+)/.exec(line);
    if (head) dev = head[1];
    const ip = /\binet (\d+\.\d+\.\d+\.\d+)\//.exec(line);
    if (ip && /wlan|ap|bt-pan/i.test(dev) && privateIp(ip[1])) found.push({ dev, ip: ip[1] });
  }
  if (!found.length) return { ok: false, error: "У магнитолы нет адреса в сети Wi-Fi: подключите её к той же сети, что и компьютер" };
  const mode = await runAdb(["-s", serial, "tcpip", "5555"], 15000);
  if (!mode.ok) return { ok: false, error: `Не удалось включить режим по сети: ${String(mode.out).trim().slice(0, 200)}` };
  await pause(2500);
  for (const f of found) {
    const c = await runAdb(["connect", `${f.ip}:5555`], 15000);
    if (c.ok) return { ok: true, address: `${f.ip}:5555` };
  }
  return { ok: false, error: `Режим включён, но компьютер не достучался до ${found.map((f) => f.ip).join(", ")}. Проверьте, что они в одной сети.` };
}

async function pair(runAdb, address, code) {
  const m = /^([\d.]+):(\d{1,5})$/.exec(String(address || "").trim());
  if (!m || !privateIp(m[1]) || +m[2] < 1 || +m[2] > 65535) return { ok: false, error: "Адрес сопряжения вида 192.168.1.5:37123 (как на экране магнитолы)" };
  if (!/^\d{6}$/.test(String(code || "").trim())) return { ok: false, error: "Код сопряжения — 6 цифр с экрана магнитолы" };
  const r = await runAdb(["pair", `${m[1]}:${m[2]}`, String(code).trim()], 20000);
  return /Successfully paired/i.test(r.out) ? { ok: true } : { ok: false, error: `Сопряжение не прошло: ${String(r.out).trim().slice(0, 200)}` };
}

module.exports = { interfaces, enableWifi, pair, privateIp };
