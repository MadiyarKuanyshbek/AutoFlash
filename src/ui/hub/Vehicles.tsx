import { useState } from "react";
import { ecuDatabase, profileFromScan, profileTitle, SOURCE_LABEL, type EcuRecord, type VehicleProfile } from "../../core/profiles";
import { cleanVin, decodeVinOffline } from "../../core/vin";
import { useSession } from "../../session";
import { useStore } from "../../storage/store";
import { newId } from "../../storage/model";
import { Body, Button, Card, Field, H2, Muted, Row } from "../kit";

const FIELDS = [
  ["vin", "VIN"],
  ["brand", "Марка"],
  ["model", "Модель"],
  ["year", "Год выпуска"],
  ["market", "Рынок / регион"],
  ["trim", "Комплектация"],
  ["engine", "Тип двигателя"],
  ["transmission", "Тип трансмиссии"],
  ["headUnit", "Модель мультимедийного блока"],
] as const;

const ECU_FIELDS = [
  ["type", "Тип блока (двигатель, коробка, мультимедиа…)"],
  ["address", "Адрес блока"],
  ["hardwareNumber", "Номер железа (HW)"],
  ["softwareNumber", "Номер ПО (SW)"],
  ["firmwareVersion", "Версия прошивки"],
  ["packageId", "Package ID"],
] as const;

type Draft = Record<string, string>;
const emptyEcu = (): Draft => ({ type: "", address: "", hardwareNumber: "", softwareNumber: "", firmwareVersion: "", packageId: "" });
const toDraft = (p: VehicleProfile): Draft => Object.fromEntries(FIELDS.map(([k]) => [k, String(p[k] ?? "")]));

export function Vehicles() {
  const session = useSession();
  const store = useStore();
  const profiles = [...store.data.profiles].sort((a, b) => b.updatedAt - a.updatedAt);
  const [editing, setEditing] = useState<{ profile: VehicleProfile; draft: Draft; ecus: Draft[] } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const open = (p: VehicleProfile) => {
    setMessage(null);
    setEditing({ profile: p, draft: toDraft(p), ecus: p.ecus.map((e) => Object.fromEntries(ECU_FIELDS.map(([k]) => [k, String(e[k] ?? "")]))) });
  };

  function decode() {
    if (!editing) return;
    const vin = cleanVin(editing.draft.vin ?? "");
    const info = decodeVinOffline(vin);
    if (!info.valid) {
      setMessage(info.problem ?? "VIN не распознан");
      return;
    }
    setEditing({ ...editing, draft: { ...editing.draft, vin, brand: editing.draft.brand || info.make || "", year: editing.draft.year || String(info.modelYear ?? ""), market: editing.draft.market || info.region || "" } });
    setMessage("Из VIN заполнены пустые поля. Проверьте их по документам машины.");
  }

  function save() {
    if (!editing) return;
    const d = editing.draft;
    const year = Number(d.year);
    if (d.year && !(year > 1980 && year < 2100)) {
      setMessage("Год выпуска — четыре цифры");
      return;
    }
    const ecus: EcuRecord[] = editing.ecus
      .filter((e) => e.type.trim())
      .map((e) => {
        const old = editing.profile.ecus.find((o) => o.type === e.type && (o.address ?? "") === e.address);
        const next: EcuRecord = { type: e.type.trim(), address: e.address.trim() || undefined, hardwareNumber: e.hardwareNumber.trim() || undefined, softwareNumber: e.softwareNumber.trim() || undefined, firmwareVersion: e.firmwareVersion.trim() || undefined, packageId: e.packageId.trim() || undefined, source: "manual" };
        // Значения не меняли — источник («прочитано из блока») остаётся прежним.
        const same = old && ECU_FIELDS.every(([k]) => (old[k] ?? "") === (next[k] ?? ""));
        return same ? old : next;
      });
    const text = (k: string) => d[k]?.trim() || undefined;
    store.saveProfile({
      id: editing.profile.id,
      simulated: editing.profile.simulated,
      updatedAt: Date.now(),
      vin: text("vin") ? cleanVin(d.vin) : undefined,
      brand: text("brand"),
      model: text("model"),
      year: d.year ? year : undefined,
      market: text("market"),
      trim: text("trim"),
      engine: text("engine"),
      transmission: text("transmission"),
      headUnit: text("headUnit"),
      ecus,
    });
    setEditing(null);
    setMessage("Профиль сохранён");
  }

  function fromScan() {
    const scan = session.liveScan;
    if (!scan) return;
    const old = store.data.profiles.find((p) => (scan.vin && p.vin === scan.vin && !!p.simulated === !!scan.simulated) || p.id === `p-${scan.vin ?? scan.scannedAt}`);
    const p = profileFromScan(scan, old);
    store.saveProfile(p);
    setMessage(`Профиль ${profileTitle(p)} обновлён из подключения: блоков ${p.ecus.length}`);
  }

  if (editing) {
    const set = (k: string, v: string) => setEditing({ ...editing, draft: { ...editing.draft, [k]: v } });
    const setEcu = (i: number, k: string, v: string) => setEditing({ ...editing, ecus: editing.ecus.map((e, j) => (j === i ? { ...e, [k]: v } : e)) });
    return (
      <>
        <H2>Профиль автомобиля</H2>
        {editing.profile.simulated ? (
          <Card tone="warn">
            <Body>SIMULATED: профиль из демонстрационных данных.</Body>
          </Card>
        ) : null}
        <Card>
          {FIELDS.map(([k, label]) => (
            <Field key={k} label={label} testID={`profile-${k}`} value={editing.draft[k]} onChangeText={(v) => set(k, v)} />
          ))}
          <Button title="Расшифровать VIN (без интернета)" kind="ghost" onPress={decode} />
        </Card>
        <H2>Блоки: ECU, TCU и другие</H2>
        {editing.ecus.map((e, i) => (
          <Card key={i}>
            {ECU_FIELDS.map(([k, label]) => (
              <Field key={k} label={label} testID={`ecu-${i}-${k}`} value={e[k]} onChangeText={(v) => setEcu(i, k, v)} autoCapitalize="none" />
            ))}
            <Button title="Убрать блок" kind="ghost" onPress={() => setEditing({ ...editing, ecus: editing.ecus.filter((_, j) => j !== i) })} />
          </Card>
        ))}
        <Button title="Добавить блок" kind="ghost" testID="ecu-add" onPress={() => setEditing({ ...editing, ecus: [...editing.ecus, emptyEcu()] })} />
        {message ? <Muted>{message}</Muted> : null}
        <Button title="Сохранить профиль" testID="profile-save" onPress={save} />
        <Button title="Отмена" kind="ghost" onPress={() => setEditing(null)} />
      </>
    );
  }

  const db = ecuDatabase(profiles);
  return (
    <>
      {message ? (
        <Card>
          <Body>{message}</Body>
        </Card>
      ) : null}
      <Button title="Новый профиль" testID="profile-new" onPress={() => open({ id: newId(), ecus: [], updatedAt: Date.now() })} />
      <Button title={session.liveScan?.simulated ? "Заполнить из симулятора (SIMULATED)" : "Заполнить из текущего подключения"} kind="ghost" testID="profile-from-scan" disabled={!session.liveScan} onPress={fromScan} />
      <H2>Vehicle Profiles</H2>
      {!profiles.length ? <Muted>Профилей пока нет. Создайте вручную или подключитесь к машине.</Muted> : null}
      {profiles.map((p) => (
        <Card key={p.id}>
          <Body style={{ fontWeight: "800" }}>{profileTitle(p)}</Body>
          <Row label="VIN" value={p.vin} mono />
          <Row label="Мультимедиа" value={p.headUnit} />
          <Row label="Блоков" value={p.ecus.length} />
          <Button title="Открыть и изменить" kind="ghost" onPress={() => open(p)} />
          <Button
            title={confirmDelete === p.id ? "Да, удалить профиль" : "Удалить"}
            kind={confirmDelete === p.id ? "danger" : "ghost"}
            onPress={() => {
              if (confirmDelete === p.id) store.removeProfile(p.id);
              setConfirmDelete(confirmDelete === p.id ? null : p.id);
            }}
          />
        </Card>
      ))}
      <H2>ECU Database</H2>
      {!db.length ? <Muted>База наполняется из профилей: впишите блоки вручную или прочитайте их из машины.</Muted> : null}
      {db.map((e, i) => (
        <Card key={`${e.profileId}-${i}`}>
          <Body style={{ fontWeight: "700" }}>{`${e.type}${e.address ? ` · ${e.address}` : ""}`}</Body>
          <Muted>{`${e.car} · ${SOURCE_LABEL[e.source]}`}</Muted>
          <Row label="HW" value={e.hardwareNumber} mono />
          <Row label="SW" value={e.softwareNumber} mono />
          <Row label="Версия" value={e.firmwareVersion} mono />
        </Card>
      ))}
    </>
  );
}
