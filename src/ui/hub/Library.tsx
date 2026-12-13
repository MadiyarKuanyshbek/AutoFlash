import { useCallback, useEffect, useState } from "react";
import { norm, type FirmwareTarget } from "../../core/compat";
import { compareVersions } from "../../core/package";
import { desktopBridge, type FirmwareEntry } from "../../transport/desktop";
import { useStore } from "../../storage/store";
import { Badge, Body, Button, Card, Field, H2, Muted, Row } from "../kit";
import { size, when } from "./parts";

const INTEGRITY = { ok: { text: "Целостность проверена", tone: "good" }, failed: { text: "Повреждён", tone: "bad" }, not_checked: { text: "Целостность не проверялась", tone: "muted" } } as const;
const SIGNATURE: Record<string, string> = { "signature-files-present": "есть файлы подписи (не проверялась)", "no-signature-files": "подписи в архиве нет", "not-applicable": "для этого формата не определяется" };

const TARGET_FIELDS = [
  ["brand", "Марка"],
  ["models", "Модели (через запятую)"],
  ["yearFrom", "Год с"],
  ["yearTo", "Год по"],
  ["markets", "Рынки / регионы"],
  ["ecuType", "Тип блока"],
  ["hardwareNumbers", "Номера железа (HW)"],
  ["softwareNumbers", "Номера ПО (SW)"],
  ["fromVersions", "Поверх каких версий ставится"],
  ["packageIds", "Package ID блока"],
] as const;

const draftOf = (e: FirmwareEntry): Record<string, string> => ({
  ...Object.fromEntries(TARGET_FIELDS.map(([k]) => [k, ([] as unknown[]).concat(e.target[k] ?? []).join(", ")])),
  version: e.version,
  packageId: e.packageId,
});

function targetOf(d: Record<string, string>): FirmwareTarget {
  const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
  const year = (s: string) => (Number(s) > 1980 && Number(s) < 2100 ? Number(s) : undefined);
  return { brand: d.brand.trim(), models: list(d.models), yearFrom: year(d.yearFrom), yearTo: year(d.yearTo), markets: list(d.markets), ecuType: d.ecuType.trim(), hardwareNumbers: list(d.hardwareNumbers), softwareNumbers: list(d.softwareNumbers), fromVersions: list(d.fromVersions), packageIds: list(d.packageIds) };
}

/** Версии одного пакета: по Package ID, а без него — по марке, модели и типу блока. */
export function versionGroups(list: FirmwareEntry[]): { key: string; items: FirmwareEntry[] }[] {
  const groups = new Map<string, FirmwareEntry[]>();
  for (const e of list) {
    const car = [e.target.brand, e.target.models?.[0], e.target.ecuType].filter(Boolean).join("|");
    const key = norm(e.packageId) || (e.target.brand && e.target.models?.[0] ? norm(car) : e.id);
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  return [...groups].map(([key, items]) => ({ key, items: items.sort((a, b) => compareVersions(b.version || "0", a.version || "0") || b.addedAt - a.addedAt) }));
}

export function Library() {
  const bridge = desktopBridge();
  const store = useStore();
  const [list, setList] = useState<FirmwareEntry[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const reload = useCallback(async () => {
    if (bridge) setList(await bridge.fw.list());
  }, [bridge]);
  useEffect(() => {
    const t = setTimeout(() => void reload(), 50);
    return () => clearTimeout(t);
  }, [reload]);

  if (!bridge)
    return (
      <Card tone="warn">
        <Body>Каталог прошивок работает в приложении для Windows.</Body>
      </Card>
    );

  async function run(label: string, fn: () => Promise<string>) {
    setBusy(label);
    setMessage(null);
    try {
      setMessage(await fn());
      await reload();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Не получилось");
    } finally {
      setBusy(null);
    }
  }

  const add = () =>
    run("add", async () => {
      const r = await bridge.fw.add();
      if (r.added) store.addDiag({ kind: "file", text: `В каталог прошивок добавлено файлов: ${r.added}` });
      return [r.added ? `Добавлено: ${r.added}` : "", r.duplicates ? `уже были в каталоге: ${r.duplicates}` : "", r.error ?? ""].filter(Boolean).join(". ") || "Ничего не добавлено";
    });

  return (
    <>
      <Button title="Добавить файлы в каталог" testID="fw-add" loading={busy === "add"} onPress={() => void add()} />
      <Muted>Файл копируется в «Документы\AutoFlash\14 Каталог прошивок». Считается SHA-256, проверяется архив. Подписи только обнаруживаются, содержимое не меняется.</Muted>
      {message ? (
        <Card>
          <Body>{message}</Body>
        </Card>
      ) : null}
      <H2>Библиотека прошивок</H2>
      {!list.length ? <Muted>Каталог пуст.</Muted> : null}
      {versionGroups(list).map((g) => (
        <Card key={g.key}>
          {g.items.length > 1 ? <Muted>{`История версий: ${g.items.length}`}</Muted> : null}
          {g.items.map((e) => (
            <Card key={e.id} tone={e.integrity.status === "failed" || e.missing ? "bad" : undefined}>
              <Body style={{ fontWeight: "800" }}>{`${e.title}${e.version ? ` · версия ${e.version}` : ""}`}</Body>
              <Badge text={e.missing ? "Файла нет на диске" : INTEGRITY[e.integrity.status].text} tone={e.missing ? "bad" : INTEGRITY[e.integrity.status].tone} />
              <Muted>{`${e.formatLabel} · ${size(e.size)} · добавлен ${when(e.addedAt)}`}</Muted>
              <Button
                title={openId === e.id ? "Свернуть" : "Подробнее"}
                kind="ghost"
                testID="fw-open"
                onPress={() => {
                  setOpenId(openId === e.id ? null : e.id);
                  setDraft(null);
                  setConfirmDelete(false);
                }}
              />
              {openId === e.id ? (
                <>
                  <Row label="SHA-256" value={e.sha256} mono />
                  <Row label="Файл" value={e.name} />
                  <Row label="Проверка" value={e.integrity.detail} />
                  <Row label="Цифровая подпись" value={SIGNATURE[e.signature.status] ?? e.signature.note} />
                  <Row label="Package ID" value={e.packageId} mono />
                  {Object.entries(e.metadata)
                    .filter(([, v]) => typeof v === "string" || typeof v === "number")
                    .slice(0, 14)
                    .map(([k, v]) => (
                      <Row key={k} label={k} value={String(v)} />
                    ))}
                  {e.archive.entries ? <Muted>{`Структура архива (${e.archive.entries} записей): ${e.archive.listing.slice(0, 15).join(", ")}${e.archive.entries > 15 ? " …" : ""}`}</Muted> : null}
                  {e.warnings.map((w) => (
                    <Muted key={w}>{`⚠ ${w}`}</Muted>
                  ))}
                  {e.history.slice(-5).map((h) => (
                    <Muted key={`${h.at}${h.what}`}>{`${when(h.at)} — ${h.what}`}</Muted>
                  ))}
                  <Button title="Проверить целостность заново" kind="ghost" loading={busy === `v-${e.id}`} onPress={() => void run(`v-${e.id}`, async () => ((await bridge.fw.verify(e.id)).ok ? "Проверка пройдена" : "Проверка не пройдена"))} />
                  {draft ? (
                    <>
                      <Field label="Версия прошивки" value={draft.version} onChangeText={(v) => setDraft({ ...draft, version: v })} />
                      <Field label="Package ID пакета" value={draft.packageId} onChangeText={(v) => setDraft({ ...draft, packageId: v })} autoCapitalize="none" />
                      {TARGET_FIELDS.map(([k, label]) => (
                        <Field key={k} label={label} testID={`fw-${k}`} value={draft[k]} onChangeText={(v) => setDraft({ ...draft, [k]: v })} autoCapitalize="none" />
                      ))}
                      <Button
                        title="Сохранить описание"
                        testID="fw-save"
                        onPress={() =>
                          void run("save", async () => {
                            const r = await bridge.fw.update(e.id, { version: draft.version, packageId: draft.packageId, target: targetOf(draft) });
                            if (r.ok) setDraft(null);
                            return r.ok ? "Сохранено" : (r.error ?? "Не сохранено");
                          })
                        }
                      />
                    </>
                  ) : (
                    <Button title="Для какой машины эта прошивка" kind="ghost" testID="fw-edit" onPress={() => setDraft(draftOf(e))} />
                  )}
                  <Button
                    title={confirmDelete ? "Да, убрать в корзину" : "Убрать из каталога"}
                    kind={confirmDelete ? "danger" : "ghost"}
                    onPress={() => {
                      if (!confirmDelete) return setConfirmDelete(true);
                      setConfirmDelete(false);
                      void run("del", async () => ((await bridge.fw.remove(e.id)).ok ? "Убрано в корзину Windows" : "Не удалось убрать"));
                    }}
                  />
                </>
              ) : null}
            </Card>
          ))}
        </Card>
      ))}
    </>
  );
}
