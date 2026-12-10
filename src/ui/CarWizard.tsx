import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { analyzeCar, identifyFamily, safeName, type Family, type Finding } from "../core/carFamily";
import { desktopBridge, type CarBuild } from "../transport/desktop";
import { RootPanel } from "./RootPanel";
import { Badge, Body, Button, Card, H2, Muted } from "./kit";

type Scan = { device: string; root: boolean; model: string; build: string; slot: string; ab: boolean; family: Family; findings: Finding[]; packages: number };
type Saved = { dir: string; device: string; at: string; model?: string; build?: string; images: string[] };

const LEVEL: Record<Finding["level"], { tone: "good" | "warn" | "muted" | "accent"; label: string }> = {
  fix: { tone: "warn", label: "Исправить" },
  add: { tone: "accent", label: "Добавить" },
  info: { tone: "muted", label: "Сведения" },
  warn: { tone: "warn", label: "Внимание" },
};

// Копии, уже начатые в этом запуске (машина + сборка): мастер не снимает одно и то же второй раз.
const autoStarted = new Set<string>();

/** Мастер машины: при подключении сам читает блок, определяет прошивку, показывает, что улучшить, и снимает копию системы. */
export function CarWizard({ serial }: { serial: string }) {
  const bridge = desktopBridge();
  const [scan, setScan] = useState<Scan | null>(null);
  const [busy, setBusy] = useState<"scan" | "backup" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [progress, setProgress] = useState("");
  const [saved, setSaved] = useState<Saved[]>([]);
  const scanned = useRef<string | null>(null);
  const [auto, setAuto] = useState(false);
  const [panel, setPanel] = useState(false);
  const [builds, setBuilds] = useState<CarBuild[]>([]);
  const [job, setJob] = useState<string | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  const [minutes, setMinutes] = useState(0);

  useEffect(() => {
    const start = Date.now();
    const t = setInterval(() => setMinutes(Math.floor((Date.now() - start) / 60000)), 15000);
    return () => clearInterval(t);
  }, []);

  const refreshSaved = useCallback(async () => {
    if (bridge) setSaved(await bridge.adb.carSaved());
  }, [bridge]);

  const doScan = useCallback(async () => {
    if (!bridge) return;
    setBusy("scan");
    setMsg(null);
    try {
      const r = await bridge.adb.carScan({ serial });
      if (!r.ok) {
        setScan(null);
        setMsg({ ok: false, text: r.error ?? "Блок не ответил" });
        return;
      }
      const props = r.props ?? {};
      const pk = r.packages ?? [];
      const device = props["ro.product.device"] ?? "";
      const list = await bridge.adb.carSaved();
      setSaved(list);
      const key = `${device}|${r.build ?? ""}`;
      // Есть root и копии этой сборки ещё нет: снимаем её сразу, без нажатия кнопки.
      if (r.root && !autoStarted.has(key) && !list.some((s) => s.device === safeName(device || r.model || "") && s.build === r.build && s.images.length)) {
        autoStarted.add(key);
        setAuto(true);
      }
      setBuilds(await bridge.adb.carBuilds({ device }));
      setScan({ device, root: !!r.root, model: r.model ?? "", build: r.build ?? "", slot: r.slot ?? "", ab: !!r.ab, family: identifyFamily(props), findings: analyzeCar(props, pk, { root: !!r.root }), packages: pk.length });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  }, [bridge, serial]);

  // При появлении машины читаем её сразу, один раз на подключение.
  useEffect(() => {
    if (!bridge || scanned.current === serial) return;
    scanned.current = serial;
    void doScan();
    void refreshSaved();
  }, [bridge, serial, doScan, refreshSaved]);

  useEffect(() => (bridge ? bridge.adb.onProgress((p) => setProgress(p.text)) : undefined), [bridge]);

  const backup = useCallback(async () => {
    if (!bridge) return;
    setBusy("backup");
    setMsg(null);
    setProgress("");
    try {
      const r = await bridge.adb.carBackup({ serial });
      if (r.ok) {
        const bad = (r.failed ?? []).map((f) => `${f.partition}: ${f.error}`);
        setMsg({ ok: true, text: `Снято и проверено: ${(r.images ?? []).map((i) => i.file).join(", ")}. Папка: ${r.dir}.${bad.length ? " Не снято: " + bad.join("; ") : ""}` });
      } else setMsg({ ok: false, text: r.error ?? "Копия не снята" });
      await refreshSaved();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  }, [bridge, serial, refreshSaved]);

  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => {
      setAuto(false);
      void backup();
    }, 0);
    return () => clearTimeout(t);
  }, [auto, backup]);

  if (!bridge) return null;

  const locked = busy !== null || job !== null;
  // Для сборки берётся самая ранняя копия этой же прошивки: это состояние машины до наших работ.
  const base = scan ? [...saved].reverse().find((s) => s.device === safeName(scan.device || scan.model) && s.build === scan.build && s.images.some((i) => i.startsWith("system"))) : undefined;

  /** Долгая работа с машиной: пока идёт, остальные кнопки выключены, этапы видны на экране. */
  async function work(name: string, fn: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setJob(name);
    setArmed(null);
    setMsg(null);
    setProgress("");
    try {
      const r = await fn();
      setMsg({ ok: r.ok, text: r.ok ? done : (r.error ?? "Не получилось") });
      if (scan) setBuilds(await bridge!.adb.carBuilds({ device: scan.device }));
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setJob(null);
    }
  }

  return (
    <Card tone="warn">
      <H2>Машина: мастер</H2>
      <Muted>Подключённая магнитола читается сама, и при наличии root копия системы снимается сразу. Прошивка и настройки магнитолы не меняются: на время копии в ней создаётся временный файл и сразу удаляется. Не отключайте кабель, пока идёт копия.</Muted>
      {busy === "scan" ? <Badge tone="muted" text="Читаю магнитолу…" /> : null}
      {scan ? (
        <View style={{ gap: 6 }}>
          <Body style={{ fontWeight: "800" }}>{scan.family.title}</Body>
          <Muted>{`Модель: ${scan.model || "?"} · сборка: ${scan.build || "?"} · приложений: ${scan.packages}${scan.ab ? ` · слот ${scan.slot || "?"}` : ""}`}</Muted>
          <Badge tone={scan.root ? "good" : "warn"} text={scan.root ? "root есть: образы снимаются" : "root нет: образы снять нельзя"} />
          <Muted>{`Что можно менять: ${scan.family.canChange}`}</Muted>
          {scan.family.buildFolder ? <Muted>{`Наша готовая сборка: папка «13 Изменённые (наши)», машина «${scan.family.buildFolder}». Записывается через «Запись и настройки магнитолы» ниже, после копии.`}</Muted> : <Muted>Готовой сборки для этого устройства нет: сначала снимите копию, по ней можно построить новую.</Muted>}
          <H2>Что можно улучшить</H2>
          {scan.findings.map((f) => (
            <View key={f.id} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
              <Badge tone={LEVEL[f.level].tone} text={LEVEL[f.level].label} />
              <Body style={{ flex: 1 }}>{f.text}</Body>
            </View>
          ))}
        </View>
      ) : null}
      <Button title="Прочитать магнитолу заново" kind="ghost" disabled={locked} onPress={() => void doScan()} />
      <Button title={busy === "backup" ? "Снимаю копию…" : "Снять копию системы (system, vendor, boot) и сохранить"} disabled={locked || (scan !== null && !scan.root)} onPress={() => void backup()} />
      {(busy === "backup" || job) && progress ? <Muted>{progress}</Muted> : null}
      {scan ? (
        <View style={{ gap: 8 }}>
          <H2>{`Новая прошивка за один визит${minutes ? ` · прошло ${minutes} мин` : ""}`}</H2>
          <Muted>{`1. Копия старой прошивки: ${base ? "есть, можно собирать" : scan.root ? "ещё не снята" : "без root снять нельзя"}.`}</Muted>
          <Muted>2. Новая прошивка собирается из копии именно этой машины: русский язык, время Казахстана, RuStore, NewPipe.</Muted>
          <Button title={job === "build" ? "Собираю…" : "Сделать новую прошивку из копии"} disabled={locked || !base} onPress={() => void work("build", () => bridge.adb.carBuild({ backupDir: base!.dir }), "Новая прошивка собрана и проверена. Теперь её можно установить.")} />
          <Muted>3. Установка идёт в свободный слот: старая прошивка не стирается, откат это переключение обратно.</Muted>
          {builds.map((b) => (
            <View key={b.dir} style={{ gap: 6, paddingTop: 6 }}>
              <Body style={{ fontWeight: "800" }}>{b.name}</Body>
              <Muted>{[...(b.changes ?? []), ...(b.skipped ?? []).map((s) => `не добавлено ${s}`)].join("; ")}</Muted>
              {armed === b.dir ? (
                <>
                  <Badge tone="warn" text="Будет перезаписан свободный слот этой магнитолы. Зажигание включено, кабель и питание не отключать." />
                  <Button title="Да, установить" disabled={locked} onPress={() => void work("install", () => bridge.adb.carInstall({ serial, dir: b.dir, confirm: true }), "Записано и проверено. Старая прошивка пока активна: нажмите «Включить новую».")} />
                  <Button title="Отмена" kind="ghost" onPress={() => setArmed(null)} />
                </>
              ) : (
                <Button title={job === "install" ? "Устанавливаю…" : b.installed ? "Установить заново" : "Установить в машину"} disabled={locked} onPress={() => setArmed(b.dir)} />
              )}
              {b.installed ? (
                <>
                  <Button title="Включить новую и перезагрузить" disabled={locked} onPress={() => void work("switch", () => bridge.adb.carSwitch({ serial, dir: b.dir, which: "new" }), "Переключено на новую, магнитола перезагружается. Дождитесь запуска и проверьте.")} />
                  <Button title="Откатить на старую прошивку" kind="ghost" disabled={locked} onPress={() => void work("switch", () => bridge.adb.carSwitch({ serial, dir: b.dir, which: "old" }), "Возвращена старая прошивка, магнитола перезагружается.")} />
                  <Muted>Откат кнопкой работает, пока магнитола загружается и видна по кабелю или Wi‑Fi. Если новая система не запустится совсем, нужен загрузчик (SP Flash Tool, MTKclient).</Muted>
                </>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
      {msg ? <Badge tone={msg.ok ? "good" : "bad"} text={msg.text} /> : null}
      <Button title={panel ? "Скрыть запись и настройки" : "Запись и настройки магнитолы"} kind="ghost" onPress={() => setPanel((v) => !v)} />
      {panel ? <RootPanel serial={serial} /> : null}
      <H2>Сохранённые копии</H2>
      {saved.length === 0 ? <Muted>Пока нет. Копия сохраняется в «4 Копии прошивок блоков\Снятые с машины» вместе с паспортом (свойства, список приложений, контрольные суммы).</Muted> : null}
      {saved.slice(0, 8).map((s) => (
        <Muted key={s.dir}>{`${s.at.slice(0, 16).replace("T", " ")} · ${s.model || s.device} · ${s.images.join(", ") || "образов нет"}`}</Muted>
      ))}
      <Button title="Открыть папку с копиями" kind="ghost" onPress={() => void bridge.adb.carOpen()} />
    </Card>
  );
}
