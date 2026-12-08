import { useState } from "react";
import { View } from "react-native";
import { desktopBridge, type RootProbe } from "../transport/desktop";
import { Badge, Body, Button, Card, H2, Muted } from "./kit";

type Msg = { ok: boolean; text: string } | null;

/** Root и работа с системой магнитолы: проверка, запись в /system, запись образа в неактивный слот A/B, откат. */
export function RootPanel({ serial }: { serial: string }) {
  const bridge = desktopBridge();
  const [probe, setProbe] = useState<RootProbe | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [image, setImage] = useState<{ path: string; size: number } | null>(null);
  const [armed, setArmed] = useState(false);
  const [flashed, setFlashed] = useState<{ cur: string; next: string } | null>(null);
  if (!bridge) return null;

  async function run<T>(name: string, fn: () => Promise<T>): Promise<T | null> {
    setBusy(name);
    setMsg(null);
    try {
      return await fn();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
      return null;
    } finally {
      setBusy(null);
    }
  }

  const check = () =>
    run("probe", async () => {
      const r = await bridge.adb.rootProbe({ serial });
      setProbe(r);
      if (!r.ok) setMsg({ ok: false, text: r.error ?? "Не удалось проверить" });
    });

  const remount = () =>
    run("remount", async () => {
      const r = await bridge.adb.remount({ serial });
      setMsg({ ok: !!r.rw, text: r.rw ? "Запись в систему разрешена." : (r.error ?? "Не удалось") + (r.notes?.length ? " " + r.notes.join(" ") : "") });
    });

  const pickAndFlash = () =>
    run("flash", async () => {
      const img = await bridge.adb.pickImage();
      if (!img) return;
      setImage(img);
      setArmed(true);
    });

  const doFlash = () =>
    run("flash", async () => {
      const r = await bridge.adb.flashSlot({ serial, base: "auto", confirm: true });
      setArmed(false);
      if (r.ok) {
        setFlashed({ cur: r.currentSlot ?? "", next: r.nextSlot ?? "" });
        setMsg({ ok: true, text: `Записано и проверено: ${r.written}. Текущая система не тронута. Слот ещё не переключён.` });
      } else setMsg({ ok: false, text: r.error ?? "Не удалось записать" });
    });

  const regional = () =>
    run("regional", async () => {
      const r = await bridge.adb.applyRegional({ serial });
      setMsg({ ok: r.ok, text: r.ok ? `Язык ${r.got?.locale}, часовой пояс ${r.got?.timezone}. ${r.note ?? ""}` : (r.error ?? "Не удалось") });
    });

  const shot = (label: string) =>
    run("shot", async () => {
      const r = await bridge.adb.screenshot({ serial, label });
      setMsg({ ok: r.ok, text: r.ok ? `Снимок сохранён (${r.width}×${r.height}): ${r.file}` : (r.error ?? "Не удалось") });
    });

  const dump = () =>
    run("dump", async () => {
      const r = await bridge.adb.dumpPartition({ serial, name: "system" });
      setMsg({ ok: r.ok, text: r.ok ? `Образ ${r.partition} снят и сверён (${((r.bytes ?? 0) / 1048576).toFixed(0)} МБ, ${r.model ?? "?"}): ${r.file}` : (r.error ?? "Не удалось") });
    });

  const nav = () =>
    run("nav", async () => {
      const st = await bridge.adb.navStatus();
      if (!st.ok) {
        setMsg({ ok: false, text: st.error ?? "Пакет навигации не найден" });
        return;
      }
      const r = await bridge.adb.navInstall({ serial });
      setMsg({ ok: r.ok, text: r.ok ? `${r.note ?? ""} Карта ${r.map} (${((r.mapBytes ?? 0) / 1048576).toFixed(0)} МБ)${r.verifiedOnDevice ? ", сверена на магнитоле" : ""}.` : (r.error ?? "Не удалось") + (r.appInstalled ? " OsmAnd уже установлен." : "") });
    });

  const switchSlot = (slot: string) =>
    run("slot", async () => {
      const r = await bridge.adb.setSlot({ serial, index: slot === "_b" ? 1 : 0 });
      setMsg({ ok: r.ok, text: r.ok ? `Слот переключён (${r.current ?? ""}). Перезагрузите магнитолу. ${r.note ?? ""}` : (r.error ?? "Не удалось") });
    });

  return (
    <Card>
      <H2>Root и запись в систему</H2>
      <Muted>Сначала проверьте, что магнитола позволяет. Ничего не записывается, пока вы сами не нажмёте нужную кнопку.</Muted>
      <Button title={busy === "probe" ? "Проверяю…" : "Проверить возможности"} kind="ghost" disabled={!!busy} onPress={() => void check()} />
      {probe?.ok ? (
        <View style={{ gap: 4 }}>
          <Body>{`Root: ${probe.root ? `есть (${probe.via})` : "нет"}`}</Body>
          <Body>{`Сборка: ${probe.build || "?"} · ${probe.type || "?"}${probe.tags ? " · " + probe.tags : ""}`}</Body>
          <Body>{`Слоты A/B: ${probe.ab ? `да, сейчас ${probe.slot || "?"}, запись пойдёт в ${probe.otherSlot ? "system" + probe.otherSlot : "—"}` : "нет"}`}</Body>
          <Body>{`Запись в /system: ${probe.canWriteSystem ? "возможна" : "не гарантирована"} · запись образа: ${probe.canFlashSlot ? "возможна" : "недоступна"}`}</Body>
          <Muted>{`Свободно: /data ${probe.freeDataMb ?? "?"} МБ, /system ${probe.freeSystemMb ?? "?"} МБ${probe.verity ? " · защита загрузки: " + probe.verity : ""}`}</Muted>
          {(probe.notes ?? []).map((n) => (
            <Badge key={n} tone="warn" text={n} />
          ))}
        </View>
      ) : null}
      <Button title={busy === "remount" ? "Включаю…" : "Разрешить запись в систему (remount)"} kind="ghost" disabled={!!busy} onPress={() => void remount()} />
      <Button title={busy === "shot" ? "Снимаю…" : "Снимок экрана магнитолы (для «было / стало»)"} kind="ghost" disabled={!!busy} onPress={() => void shot("снимок")} />
      <Button title={busy === "dump" ? "Снимаю образ (несколько минут)…" : "Снять образ system с магнитолы на компьютер (резервная копия)"} kind="ghost" disabled={!!busy || !probe?.root} onPress={() => void dump()} />
      <Button title={busy === "nav" ? "Устанавливаю навигацию (несколько минут)…" : "Навигация Казахстан: OsmAnd + офлайн-карта"} kind="ghost" disabled={!!busy} onPress={() => void nav()} />
      <Button title={busy === "regional" ? "Применяю…" : "Русский язык и время Казахстана (UTC+5) на магнитоле"} kind="ghost" disabled={!!busy || !probe?.root} onPress={() => void regional()} />
      <Button title="Записать образ (system, vendor или boot) в неактивный слот…" kind="ghost" disabled={!!busy || !probe?.canFlashSlot} onPress={() => void pickAndFlash()} />
      {!probe?.canFlashSlot ? <Muted>Запись образа станет доступна после проверки, если есть root и слоты A/B.</Muted> : null}
      {armed && image ? (
        <Card tone="warn">
          <H2>Подтвердите запись</H2>
          <Body>{`Образ: ${image.path.split(/[\\\\/]/).pop()} (${(image.size / 1048576).toFixed(0)} МБ).`}</Body>
          <Body>{`Будет перезаписан неактивный слот${probe?.otherSlot ? " (" + probe.otherSlot + ")" : ""}, раздел определён по имени файла. Текущая система не изменится, откат: переключить слот обратно. Образ сверяется по хешу до и после записи.`}</Body>
          <Button title={busy === "flash" ? "Записываю…" : "Да, записать"} kind="danger" disabled={!!busy} onPress={() => void doFlash()} />
          <Button title="Отмена" kind="ghost" onPress={() => setArmed(false)} />
        </Card>
      ) : null}
      {flashed ? (
        <View style={{ gap: 6 }}>
          <Button title={`Переключить на новый слот (${flashed.next})`} disabled={!!busy} onPress={() => void switchSlot(flashed.next)} />
          <Button title={`Откат: вернуть слот ${flashed.cur}`} kind="ghost" disabled={!!busy} onPress={() => void switchSlot(flashed.cur)} />
        </View>
      ) : null}
      {msg ? <Badge tone={msg.ok ? "good" : "bad"} text={msg.text} /> : null}
    </Card>
  );
}
