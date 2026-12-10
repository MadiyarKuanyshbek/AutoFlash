import { useEffect, useState } from "react";
import { parseDevices, type AdbDevice } from "../core/adb";
import { desktopBridge } from "../transport/desktop";
import { CarWizard } from "./CarWizard";
import { Body, Card, Muted } from "./kit";

/** Следит за подключением магнитолы (USB-кабель или Wi‑Fi в той же сети) и сразу открывает мастер машины. */
export function HeadUnitWatch() {
  const bridge = desktopBridge();
  const [devices, setDevices] = useState<AdbDevice[]>([]);

  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    let busy = false;
    let lastScan = 0;
    const poll = async () => {
      if (busy) return;
      busy = true;
      try {
        const list = parseDevices((await bridge.adb.run({ op: "devices" })).out).filter((d) => !d.id.startsWith("emulator"));
        if (alive) setDevices((old) => (JSON.stringify(old) === JSON.stringify(list) ? old : list));
        // Кабеля нет: раз в полминуты ищем магнитолу в той же сети Wi‑Fi и подключаемся сами.
        if (!list.length && Date.now() - lastScan > 30000) {
          lastScan = Date.now();
          const found = ((await bridge.net.scan()) ?? []).filter((d) => d.port === 5555);
          if (found.length === 1 && alive) await bridge.adb.run({ op: "connect", address: `${found[0].ip}:${found[0].port}` });
        }
      } catch {
        // adb не ответил: попробуем в следующий раз
      } finally {
        busy = false;
      }
    };
    const first = setTimeout(() => void poll(), 1500);
    const timer = setInterval(() => void poll(), 4000);
    return () => {
      alive = false;
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [bridge]);

  const ready = devices.find((d) => d.state === "device");
  if (ready) return <CarWizard key={ready.id} serial={ready.id} />;
  const waiting = devices.find((d) => d.state === "unauthorized");
  if (!waiting) return null;
  return (
    <Card tone="warn">
      <Body style={{ fontWeight: "800" }}>Магнитола видна, но не разрешила отладку</Body>
      <Muted>На экране магнитолы нажмите «Разрешить отладку по USB» (отметьте «Всегда разрешать»). Мастер откроется сам.</Muted>
    </Card>
  );
}
