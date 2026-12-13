import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { providerStatuses, type CommDevice, type CommInput, type ProviderStatus } from "../../core/comm";
import { headUnitEcu, mergeEcus, type VehicleProfile } from "../../core/profiles";
import { DEMO_VEHICLES } from "../../core/sim/vehicles";
import { useSession } from "../../session";
import { useStore } from "../../storage/store";
import { desktopBridge } from "../../transport/desktop";
import { createWifiTransport } from "../../transport/wifi";
import { Badge, Body, Button, Card, Field, H2, Muted, Row } from "../kit";

const STATE = {
  connected: { text: "Подключено", tone: "good" },
  found: { text: "Найдено", tone: "warn" },
  none: { text: "Hardware Not Connected", tone: "muted" },
  simulated: { text: "SIMULATED", tone: "accent" },
} as const;

type Head = { serial: string; model: string; build: string; props: Record<string, string>; root: boolean };

export function Connections() {
  const router = useRouter();
  const session = useSession();
  const store = useStore();
  const bridge = desktopBridge();
  const [input, setInput] = useState<Omit<CommInput, "active">>({ scan: [], adbDevices: "", interfaces: [], bluetooth: [], j2534: [] });
  const [internet, setInternet] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [head, setHead] = useState<Head | null>(null);
  const [pairAddress, setPairAddress] = useState("");
  const [pairCode, setPairCode] = useState("");

  const refresh = useCallback(async () => {
    if (!bridge) return;
    setBusy("scan");
    try {
      const [scan, adb, interfaces, j2534, net] = await Promise.all([bridge.net.scan(), bridge.adb.run({ op: "devices" }), bridge.comm.interfaces(), bridge.j2534.list(), bridge.net.status()]);
      setInput((v) => ({ ...v, scan, adbDevices: adb.out, interfaces, j2534 }));
      setInternet(net.internet);
    } catch {
      setMessage("Не удалось опросить оборудование. Повторите.");
    } finally {
      setBusy(null);
    }
  }, [bridge]);
  useEffect(() => {
    const t = setTimeout(() => void refresh(), 100);
    return () => clearTimeout(t);
  }, [refresh]);

  const c = session.connection;
  const providers = providerStatuses({ ...input, active: c.status === "ready" ? { kind: c.kind, label: c.label } : null });

  async function run(label: string, fn: () => Promise<string | null>) {
    setBusy(label);
    setMessage(null);
    try {
      setMessage(await fn());
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Не получилось");
    } finally {
      setBusy(null);
    }
  }

  const searchBluetooth = () =>
    run("bt", async () => {
      const r = await bridge!.bluetooth.scan();
      setInput((v) => ({ ...v, bluetooth: r.devices.map((d) => d.name).filter(Boolean) }));
      return r.ok ? `Bluetooth: найдено устройств ${r.devices.length}` : (r.error ?? "Поиск по Bluetooth не удался");
    });

  const adbConnect = (address: string) =>
    run(address, async () => {
      const r = await bridge!.adb.run({ op: "connect", address });
      store.addDiag({ kind: "connect", text: `ADB по сети ${address}: ${r.ok ? "подключено" : "не удалось"}` });
      await refresh();
      return r.ok ? `Подключено к ${address}` : `Не удалось подключиться к ${address}. Разрешите отладку на экране магнитолы.`;
    });

  const wifiEnable = (serial: string) =>
    run(`wifi-${serial}`, async () => {
      const r = await bridge!.comm.wifiEnable(serial);
      if (r.ok) store.addDiag({ kind: "connect", text: `Включено подключение по Wi-Fi: ${r.address}` });
      await refresh();
      return r.ok ? `Готово: магнитола доступна по Wi-Fi (${r.address}). Кабель можно отсоединить. До перезагрузки магнитолы.` : (r.error ?? "Не удалось");
    });

  const read = (serial: string) =>
    run(`read-${serial}`, async () => {
      const r = await bridge!.adb.carScan({ serial });
      if (!r.ok || !r.props) return r.error ?? "Не удалось прочитать магнитолу";
      setHead({ serial, model: r.model ?? "", build: r.build ?? "", props: r.props, root: !!r.root });
      store.addDiag({ kind: "identify", text: `Прочитана магнитола: ${r.model ?? serial}, сборка ${r.build ?? "?"}` });
      return null;
    });

  function saveHead(h: Head) {
    const id = `hu-${h.props["ro.serialno"] || h.serial}`;
    const old = store.data.profiles.find((p) => p.id === id);
    const profile: VehicleProfile = { ...old, id, headUnit: h.model, ecus: mergeEcus(old?.ecus ?? [], [headUnitEcu(h.props)]), updatedAt: Date.now() };
    store.saveProfile(profile);
    setMessage("Сохранено в «Автомобили и блоки». Марку, модель и год впишите там: магнитола их не сообщает.");
  }

  const action = (p: ProviderStatus, d: CommDevice) => {
    if (d.kind === "headunit") {
      const connected = !!d.ready;
      return (
        <>
          {p.id === "wifi" && !connected ? <Button title="Подключиться" loading={busy === d.id} onPress={() => void adbConnect(d.address!)} /> : null}
          {connected ? <Button title="Прочитать магнитолу" kind="ghost" loading={busy === `read-${d.id}`} onPress={() => void read(d.id)} /> : null}
          {connected && p.id === "usb" ? <Button title="Включить подключение по Wi-Fi" kind="ghost" testID="wifi-enable" loading={busy === `wifi-${d.id}`} onPress={() => void wifiEnable(d.id)} /> : null}
        </>
      );
    }
    if (d.kind === "obd" && p.id === "wifi") {
      const [ip, port] = d.address!.split(":");
      return <Button title="Подключить адаптер" onPress={() => void session.connect(createWifiTransport(ip, Number(port)))} />;
    }
    return null;
  };

  return (
    <>
      <Card tone={internet === false ? "warn" : undefined}>
        <Body style={{ fontWeight: "800" }}>{internet === false ? "Работа без интернета: сети нет" : "Работа без интернета готова"}</Body>
        <Muted>Каталог прошивок, профили, совместимость, симулятор и история работают без интернета. Интернет нужен только для поиска файлов.</Muted>
      </Card>
      {!bridge ? (
        <Card tone="warn">
          <Body>Поиск оборудования работает в приложении для Windows.</Body>
        </Card>
      ) : (
        <Button title="Обновить список оборудования" testID="hub-refresh" loading={busy === "scan"} onPress={() => void refresh()} />
      )}
      {message ? (
        <Card>
          <Body>{message}</Body>
        </Card>
      ) : null}

      <H2>Hardware Status</H2>
      {providers.map((p) => (
        <Card key={p.id} tone={p.state === "connected" ? "good" : undefined}>
          <Body style={{ fontWeight: "800" }}>{p.title}</Body>
          <Badge text={STATE[p.state].text} tone={STATE[p.state].tone} />
          <Muted>{p.message}</Muted>
          {p.devices.map((d) => (
            <Card key={d.id}>
              <Body>{d.label}</Body>
              {action(p, d)}
            </Card>
          ))}
          {p.id === "bluetooth" && bridge ? <Button title="Искать по Bluetooth" kind="ghost" loading={busy === "bt"} onPress={() => void searchBluetooth()} /> : null}
          {p.id === "simulator" ? (
            <>
              {DEMO_VEHICLES.map((v, i) => (
                <Button key={v.label} title={`SIMULATED: ${v.short ?? v.label}`} kind="ghost" testID={`sim-${i}`} onPress={() => void session.connectDemo(i)} />
              ))}
            </>
          ) : null}
        </Card>
      ))}
      {c.status === "ready" ? <Button title="Отключиться" kind="ghost" onPress={() => void session.disconnect()} /> : null}

      {head ? (
        <Card tone="good">
          <Body style={{ fontWeight: "800" }}>Определение машины: магнитола</Body>
          <Row label="Модель блока" value={head.model} />
          <Row label="Устройство" value={head.props["ro.product.device"]} mono />
          <Row label="Сборка (ПО)" value={head.build} mono />
          <Row label="Android" value={head.props["ro.build.version.release"]} />
          <Row label="Root" value={head.root ? "есть" : "нет"} />
          <Button title="Сохранить в профиль" onPress={() => saveHead(head)} />
          <Button title="Копия, новая прошивка, установка и откат" kind="ghost" onPress={() => router.push("/")} />
        </Card>
      ) : null}

      {bridge ? (
        <Card>
          <Body style={{ fontWeight: "800" }}>Сопряжение по Wi-Fi (Android 11 и новее)</Body>
          <Muted>На магнитоле: Для разработчиков → Отладка по Wi-Fi → Подключить с помощью кода. Впишите адрес и код с экрана.</Muted>
          <Field label="Адрес сопряжения" value={pairAddress} onChangeText={setPairAddress} placeholder="192.168.1.5:37123" autoCapitalize="none" />
          <Field label="Код из 6 цифр" value={pairCode} onChangeText={setPairCode} keyboardType="number-pad" />
          <Button
            title="Сопрячь"
            kind="ghost"
            loading={busy === "pair"}
            disabled={!pairAddress || !pairCode}
            onPress={() =>
              void run("pair", async () => {
                const r = await bridge.comm.pair(pairAddress.trim(), pairCode.trim());
                return r.ok ? "Сопряжено. Теперь подключитесь по адресу с главного экрана «Отладка по Wi-Fi» (порт там другой)." : (r.error ?? "Не удалось");
              })
            }
          />
          <Field label="Подключиться по адресу" value={head?.serial.includes(":") ? head.serial : undefined} onSubmitEditing={(e) => void adbConnect(e.nativeEvent.text.trim())} placeholder="192.168.1.5:41999 и Enter" autoCapitalize="none" />
        </Card>
      ) : null}

      <Card>
        <Body style={{ fontWeight: "800" }}>Что можно по каждому каналу</Body>
        <Muted>• Wi-Fi: прочитать магнитолу, снять копию, установить прошивку и приложения.</Muted>
        <Muted>• USB-кабель: то же самое, надёжнее и быстрее всего.</Muted>
        <Muted>• Bluetooth: адаптер OBD и отправка APK-файлов. Саму магнитолу — только если она раздаёт сеть по Bluetooth, и копия по ней шла бы часами.</Muted>
        <Muted>• J2534: показываются установленные драйверы; обмен с блоками по J2534 пока не реализован.</Muted>
      </Card>
    </>
  );
}
