import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useStore } from "../../storage/store";
import { Chips, when } from "../../ui/hub/parts";
import { Body, Card, H1, H2, Muted, Screen } from "../../ui/kit";

const KINDS = [
  ["all", "Всё"],
  ["connect", "Подключения"],
  ["identify", "Определение"],
  ["compat", "Совместимость"],
  ["file", "Файлы"],
  ["work", "Установки и настройки"],
] as const;

type Item = { id: string; at: number; kind: string; text: string; simulated?: boolean };

/** История: всё, что приложение делало с машинами и файлами. Тестовые записи помечены SIMULATED. */
export default function HistoryTab() {
  const { data } = useStore();
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>("all");
  // Список рисуется только на открытой вкладке: длинная история не должна висеть за другими экранами.
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  if (!focused) return <Screen>{null}</Screen>;
  const actions: Record<string, string> = { downloaded: "Скачан", accepted: "Принят", rejected: "Отклонён", returned: "Возвращён", installed: "Установлен", restored: "Восстановлен", uninstalled: "Удалён" };
  const items: Item[] = [
    ...data.diag,
    ...data.fileLog.map((f) => ({ id: f.id, at: f.at, kind: "file", text: `${actions[f.action] ?? f.action}: ${f.name}${f.car ? ` (${f.car.title})` : ""}` })),
    ...data.installs.map((i, n) => ({ id: `i${n}`, at: i.at, kind: "work", text: `Прошивка блока ${i.ecuTxId}: пакет ${i.packageId} ${i.version} (VIN ${i.vin})` })),
    ...data.coding.map((c) => ({ id: c.id, at: c.at, kind: "work", text: `Настройка блока «${c.ecuName}»: ${c.pkgTitle} (VIN ${c.vin})` })),
  ];
  const shown = items.filter((i) => kind === "all" || i.kind === kind).sort((a, b) => b.at - a.at);
  return (
    <Screen>
      <H1>История сделанных работ</H1>
      <H2>Журнал диагностики</H2>
      <Chips items={KINDS} value={kind} onPick={setKind} testPrefix="history" />
      {!shown.length ? (
        <Card>
          <Muted>Здесь пока ничего нет. Подключения, определения машин, проверки и работы с файлами записываются сами.</Muted>
        </Card>
      ) : null}
      {shown.slice(0, 200).map((i) => (
        <Card key={i.id} tone={i.simulated ? "warn" : undefined}>
          <Muted>{`${when(i.at)}${i.simulated ? " · SIMULATED" : ""}`}</Muted>
          <Body>{i.text}</Body>
        </Card>
      ))}
    </Screen>
  );
}
