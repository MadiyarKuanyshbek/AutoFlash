import { useEffect, useState } from "react";
import { View } from "react-native";
import { matchesCar } from "../core/ourMatch";
import { desktopBridge, type OurBuild } from "../transport/desktop";
import { Badge, Body, Button, Card, H2, Muted } from "./kit";

const gb = (n: number) => (n >= 1073741824 ? `${(n / 1073741824).toFixed(2)} ГБ` : `${(n / 1048576).toFixed(0)} МБ`);

/** Наши готовые прошивки с диска. Если передана машина, только подходящие ей. */
export function OurBuilds({ car }: { car?: { make: string; model: string } }) {
  const bridge = desktopBridge();
  const [builds, setBuilds] = useState<OurBuild[] | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, { ok: boolean; text: string }>>({});

  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    void bridge.ours.list().then((r) => alive && setBuilds(r));
    return () => {
      alive = false;
    };
  }, [bridge]);

  if (!bridge || !builds) return null;
  const shown = car ? builds.filter((b) => matchesCar(b.car, car)) : builds;
  if (!shown.length && car) return null;

  async function verify(dir: string) {
    setChecking(dir);
    const r = await bridge!.ours.verify(dir);
    setResults((m) => ({ ...m, [dir]: { ok: r.ok, text: r.ok ? `Контрольные суммы совпали (файлов: ${r.checked}).` : (r.error ?? "Проверка не прошла") } }));
    setChecking(null);
  }

  return (
    <Card tone="good">
      <H2>{`Наши готовые прошивки (${shown.length})`}</H2>
      <Muted>Изменённые нами образы с компьютера. Собраны и проверены по файлам, на настоящей машине ещё не запускались.</Muted>
      {shown.length === 0 ? <Muted>Пока пусто: папка «13 Изменённые (наши)» не содержит образов.</Muted> : null}
      {shown.map((b) => (
        <View key={b.dir} testID="our-build" style={{ gap: 4, paddingTop: 8 }}>
          <Body style={{ fontWeight: "800" }}>{`${b.car} · ${b.version}`}</Body>
          {b.about.slice(0, 5).map((t) => (
            <Muted key={t}>• {t}</Muted>
          ))}
          {b.images.map((i) => (
            <Muted key={i.file}>{`${i.file} · ${gb(i.bytes)}${i.unchanged ? " · заводской, без изменений" : ""}`}</Muted>
          ))}
          <Button title="Открыть папку" kind="ghost" onPress={() => void bridge.ours.open(b.dir)} />
          <Button title={checking === b.dir ? "Проверяю…" : "Проверить файлы"} kind="ghost" disabled={checking !== null} onPress={() => void verify(b.dir)} />
          {results[b.dir] ? <Badge tone={results[b.dir].ok ? "good" : "bad"} text={results[b.dir].text} /> : null}
        </View>
      ))}
    </Card>
  );
}
