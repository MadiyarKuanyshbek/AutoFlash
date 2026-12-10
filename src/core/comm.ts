// Единый слой связи: Wi-Fi, Bluetooth, USB, J2534 и симулятор описываются одинаково.
// Состояние строится только из того, что действительно найдено на компьютере; чего нет — «Hardware Not Connected».
import { parseDevices } from "./adb";

export type ProviderId = "wifi" | "bluetooth" | "usb" | "j2534" | "simulator";
export type DeviceKind = "obd" | "headunit" | "driver" | "bluetooth" | "simulated";

export type CommDevice = { id: string; label: string; kind: DeviceKind; address?: string; /** Магнитола подключена и разрешила отладку. */ ready?: boolean };
export type ProviderStatus = {
  id: ProviderId;
  title: string;
  /** connected: есть живое соединение; found: оборудование видно, но не подключено; none: ничего нет. */
  state: "connected" | "found" | "none" | "simulated";
  message: string;
  devices: CommDevice[];
};

export const NOT_CONNECTED = "Hardware Not Connected";

export type NetInterface = { name: string; address: string; bluetooth: boolean };

export type CommInput = {
  /** Что ответило в локальной сети. */
  scan: { ip: string; port: number }[];
  /** Вывод «adb devices». */
  adbDevices: string;
  interfaces: NetInterface[];
  /** Имена найденных рядом Bluetooth-устройств (пусто, пока поиск не запускали). */
  bluetooth: string[];
  j2534: { name: string; vendor: string }[];
  /** Текущее соединение приложения с адаптером OBD. */
  active?: { kind: string; label: string } | null;
};

const OBD_NAME = /obd|elm|vgate|vlinker|veepeak|icar|konnwei/i;

export function providerStatuses(x: CommInput): ProviderStatus[] {
  const adb = parseDevices(x.adbDevices).filter((d) => !d.id.startsWith("emulator"));
  const head = (d: { id: string; state: string }): CommDevice => ({
    id: d.id,
    kind: "headunit",
    address: d.id,
    ready: d.state === "device",
    label: d.state === "device" ? `Магнитола ${d.id}` : `Магнитола ${d.id}: ${d.state === "unauthorized" ? "разрешите отладку на экране" : "не отвечает"}`,
  });
  const make = (id: ProviderId, title: string, devices: CommDevice[], activeKinds: string[], empty: string): ProviderStatus => {
    const live = x.active && activeKinds.includes(x.active.kind) ? x.active.label : null;
    const ready = devices.some((d) => d.ready);
    return {
      id,
      title,
      devices,
      state: live || ready ? "connected" : devices.length ? "found" : "none",
      message: live ? `Подключено: ${live}` : devices.length ? `Найдено: ${devices.length}` : `${NOT_CONNECTED}. ${empty}`,
    };
  };

  const wifiHeads = adb.filter((d) => d.id.includes(":")).map(head);
  const wifi = [
    ...wifiHeads,
    ...x.scan
      .filter((h) => !(h.port === 5555 && wifiHeads.some((d) => d.id === `${h.ip}:${h.port}`)))
      .map((h): CommDevice => (h.port === 5555 ? { id: `${h.ip}:${h.port}`, kind: "headunit", address: `${h.ip}:${h.port}`, label: `Магнитола ${h.ip}: найдена в сети, не подключена` } : { id: `${h.ip}:${h.port}`, kind: "obd", address: `${h.ip}:${h.port}`, label: `Wi-Fi адаптер OBD ${h.ip}:${h.port}` })),
  ];
  const bt: CommDevice[] = x.bluetooth.map((name) => ({ id: name, kind: OBD_NAME.test(name) ? "obd" : "bluetooth", label: OBD_NAME.test(name) ? `${name} (похоже на адаптер OBD)` : name }));
  const pan = x.interfaces.filter((i) => i.bluetooth);
  const usb = adb.filter((d) => !d.id.includes(":")).map(head);

  const btStatus = make("bluetooth", "Bluetooth VCI", bt, ["ble", "webbluetooth"], "Включите адаптер OBD и нажмите «Искать по Bluetooth».");
  if (pan.length) btStatus.message += ` · есть сеть по Bluetooth (${pan.map((i) => i.address).join(", ")})`;

  return [
    make("wifi", "Wi-Fi VCI", wifi, ["wifi"], "Подключите компьютер и магнитолу (или адаптер) к одной сети Wi-Fi."),
    btStatus,
    make("usb", "USB VCI", usb, ["serial"], "Соедините кабелем и включите отладку по USB на магнитоле или подключите USB-адаптер OBD."),
    {
      id: "j2534",
      title: "J2534 PassThru",
      devices: x.j2534.map((d) => ({ id: d.name, kind: "driver" as const, label: `${d.name}${d.vendor ? ` (${d.vendor})` : ""}: драйвер установлен` })),
      state: "none",
      message: x.j2534.length ? `${NOT_CONNECTED}. Драйверы найдены: ${x.j2534.length}; связь с устройством J2534 в этой версии не открывается.` : `${NOT_CONNECTED}. Драйверы J2534 на компьютере не установлены.`,
    },
    {
      id: "simulator",
      title: "Diagnostic Simulator",
      devices: [],
      state: "simulated",
      message: x.active?.kind === "demo" ? `SIMULATED · подключён: ${x.active.label}` : "SIMULATED · демонстрационный режим, настоящей машины нет",
    },
  ];
}
