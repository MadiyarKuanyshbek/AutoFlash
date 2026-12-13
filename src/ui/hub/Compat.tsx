import { useCallback, useEffect, useState } from "react";
import { COMPAT_META, evaluate, reportText, type CompatCheck } from "../../core/compat";
import { identityOf, profileTitle } from "../../core/profiles";
import { desktopBridge, type FirmwareEntry } from "../../transport/desktop";
import { useStore } from "../../storage/store";
import { Badge, Body, Button, Card, H2, Muted } from "../kit";
import { Chips } from "./parts";

const MARK: Record<CompatCheck["result"], string> = { match: "✔ совпадает", mismatch: "✖ не совпадает", unknown_vehicle: "? не указано у машины", unknown_package: "? не указано в пакете" };

export function Compat() {
  const store = useStore();
  const bridge = desktopBridge();
  const [list, setList] = useState<FirmwareEntry[]>([]);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [ecuIndex, setEcuIndex] = useState<string>("0");
  const [fwId, setFwId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (bridge) setList(await bridge.fw.list());
  }, [bridge]);
  useEffect(() => {
    const t = setTimeout(() => void reload(), 50);
    return () => clearTimeout(t);
  }, [reload]);

  const profiles = store.data.profiles;
  const profile = profiles.find((p) => p.id === profileId) ?? profiles[0];
  const ecu = profile?.ecus[Number(ecuIndex)] ?? profile?.ecus[0];
  const fw = list.find((e) => e.id === fwId) ?? list[0];
  const identity = profile && ecu ? identityOf(profile, ecu) : null;
  const report = identity && fw ? evaluate(identity, fw.target, { confirmations: fw.confirmed, integrityFailed: fw.integrity.status === "failed" || fw.missing }) : null;

  return (
    <>
      <H2>Отчёт о совместимости</H2>
      {!profile ? <Muted>Сначала создайте профиль в разделе «Автомобили и блоки».</Muted> : null}
      {profile && !ecu ? <Muted>{`В профиле «${profileTitle(profile)}» нет блоков: добавьте блок с номерами железа и ПО.`}</Muted> : null}
      {!list.length ? <Muted>Сначала добавьте прошивку в разделе «Прошивки».</Muted> : null}
      {profiles.length ? (
        <>
          <Muted>Автомобиль</Muted>
          <Chips items={profiles.map((p) => [p.id, profileTitle(p)] as const)} value={profile?.id ?? null} onPick={(v) => { setProfileId(v); setEcuIndex("0"); setMessage(null); }} testPrefix="compat-car" />
        </>
      ) : null}
      {profile?.ecus.length ? (
        <>
          <Muted>Блок</Muted>
          <Chips items={profile.ecus.map((e, i) => [String(i), e.type] as const)} value={ecuIndex} onPick={(v) => { setEcuIndex(v); setMessage(null); }} />
        </>
      ) : null}
      {list.length ? (
        <>
          <Muted>Прошивка</Muted>
          <Chips items={list.map((e) => [e.id, `${e.title}${e.version ? ` · ${e.version}` : ""}`] as const)} value={fw?.id ?? null} onPick={(v) => { setFwId(v); setMessage(null); }} testPrefix="compat-fw" />
        </>
      ) : null}
      {report && identity && fw ? (
        <Card tone={report.status === "verified" ? "good" : report.status === "incompatible" ? "bad" : "warn"}>
          <Badge text={`${COMPAT_META[report.status].label} · ${COMPAT_META[report.status].english}`} tone={COMPAT_META[report.status].tone} />
          <Body>{report.summary}</Body>
          {identity.simulated ? <Body>SIMULATED: данные машины тестовые.</Body> : null}
          {report.checks.map((c) => (
            <Card key={c.field}>
              <Body style={{ fontWeight: "700" }}>{`${c.label}: ${MARK[c.result]}`}</Body>
              <Muted>{`Машина: ${c.vehicle} · Пакет: ${c.required}`}</Muted>
            </Card>
          ))}
          <Button
            title="Сохранить отчёт в файл"
            kind="ghost"
            disabled={!bridge}
            onPress={() => {
              store.addDiag({ kind: "compat", text: `Совместимость «${fw.title}» и ${profileTitle(profile!)}: ${COMPAT_META[report.status].label}`, simulated: identity.simulated });
              void bridge!.files.saveText(reportText(fw.title, identity, report), "Отчёт о совместимости", "txt");
            }}
          />
          {report.status === "not_verified" && !identity.simulated && identity.hardwareNumber && identity.softwareNumber ? (
            <Button
              title="Я устанавливал это на такой блок, всё работает"
              testID="compat-confirm"
              kind="ghost"
              onPress={() =>
                void bridge!.fw.update(fw.id, { confirm: { hardwareNumber: identity.hardwareNumber!, softwareNumber: identity.softwareNumber! } }).then((r) => {
                  setMessage(r.ok ? "Подтверждение записано" : (r.error ?? "Не записано"));
                  store.addDiag({ kind: "compat", text: `Подтверждена установка «${fw.title}» на ${identity.hardwareNumber} / ${identity.softwareNumber}` });
                  return reload();
                })
              }
            />
          ) : null}
          {message ? <Muted>{message}</Muted> : null}
        </Card>
      ) : null}
      <Muted>Отчёт ничего не устанавливает. Совпадение названия модели само по себе не считается совместимостью.</Muted>
    </>
  );
}
