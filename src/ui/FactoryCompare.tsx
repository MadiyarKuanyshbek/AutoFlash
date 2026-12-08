import { useState } from "react";
import { Image, Pressable, Text, View, useWindowDimensions } from "react-native";
import type { CompareCar, FirmwareOption } from "../core/firmwareCompare";
import { Badge, Body, Card, H2, Muted, colors } from "./kit";

/** Строка «название — значение»: названия в ровном столбце слева, значения выровнены по левому краю и переносятся. */
function Fact({ label, value }: { label: string; value: string }) {
  // На узком экране (телефон) название стоит над значением, иначе значение сжимается в узкий столбец.
  const narrow = useWindowDimensions().width < 560;
  return (
    <View style={{ flexDirection: narrow ? "column" : "row", gap: narrow ? 2 : 12, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <Muted style={narrow ? undefined : { width: 150 }}>{label}</Muted>
      <Body style={{ flex: 1, flexShrink: 1 }}>{value}</Body>
    </View>
  );
}

// Картинки — настоящие файлы из заводской прошивки GS8 II (ZHLauncher.apk).
const BACKGROUNDS: Record<string, number> = {
  main: require("../../assets/gs8/bg_main.jpg"),
  normal: require("../../assets/gs8/bg_normal.jpg"),
  eco: require("../../assets/gs8/bg_eco.jpg"),
  sport: require("../../assets/gs8/bg_sport.jpg"),
  snow: require("../../assets/gs8/bg_snow.jpg"),
  sand: require("../../assets/gs8/bg_sand.jpg"),
  mud: require("../../assets/gs8/bg_mud.jpg"),
};
const OURS_IMAGES: Record<string, { title: string; src: number }[]> = {
  v4: [
    { title: "Общий вид: сток слева, v4 справа", src: require("../../assets/gs8/v4_overview.png") },
    { title: "Надписи главного экрана", src: require("../../assets/gs8/v4_launcher.png") },
    { title: "Настройки Wi‑Fi: китайский текст стал русским", src: require("../../assets/gs8/v4_wifi.png") },
    { title: "Приложения и карта", src: require("../../assets/gs8/v4_apps.png") },
  ],
};
const CAR_IMAGE: number = require("../../assets/gs8/car.png");

export type PickerItem = { id: string; title: string; subtitle: string; tag: string; tone: "muted" | "good" | "warn" };

/** Выбор прошивки: список строк с кружком, у каждой название, дата и метка. Выбранная подсвечена. */
export function FirmwarePicker({ items, value, onChange }: { items: PickerItem[]; value: string; onChange: (id: string) => void }) {
  return (
    <Card>
      <H2>Прошивка</H2>
      <Muted>Выберите прошивку, чтобы увидеть, что в ней и что меняется.</Muted>
      {items.map((it) => {
        const on = it.id === value;
        return (
          <Pressable
            key={it.id}
            testID={`fw-${it.id}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(it.id)}
            style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: on ? colors.accent : colors.border, backgroundColor: on ? colors.cardAlt : "transparent" }}
          >
            <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: on ? colors.accent : colors.muted, alignItems: "center", justifyContent: "center" }}>
              {on ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent }} /> : null}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: colors.text, fontWeight: "800", fontSize: 14 }}>{it.title}</Text>
              <Muted>{it.subtitle}</Muted>
              <Badge text={it.tag} tone={it.tone} />
            </View>
          </Pressable>
        );
      })}
    </Card>
  );
}

/** Список для выбора по данным машины: сначала заводские, потом наши. */
export function pickerItemsOf(car: CompareCar): PickerItem[] {
  const tag = (o: FirmwareOption): PickerItem["tag"] => (o.kind === "ours" ? "наша" : o.detailed ? "разобрана" : "не разобрана");
  const order = [...car.options.filter((o) => o.kind === "stock"), ...car.options.filter((o) => o.kind === "ours")];
  return order.map((o) => ({ id: o.id, title: o.title, subtitle: o.subtitle, tag: tag(o), tone: o.kind === "ours" ? "good" : o.detailed ? "muted" : "warn" }));
}

/** Заводская прошивка машины: как выглядит, что внутри, чего нет. Сторона «после» показывает только то, что мы реально изменили. */
export function FactoryCompare({ car, side, optionId }: { car: CompareCar; side: "before" | "after"; optionId: string }) {
  const [mode, setMode] = useState("main");
  const [boxW, setBoxW] = useState(0);
  const previewW = Math.max(0, Math.min(boxW, 720));
  const previewH = Math.round((previewW * 9) / 16);
  const opt = car.options.find((o) => o.id === optionId) ?? car.options[0];
  const base = (opt.baseId ? car.options.find((o) => o.id === opt.baseId) : undefined) ?? opt;
  const oursOfBase = car.options.filter((o) => o.kind === "ours" && o.baseId === opt.id);

  return (
    <>
      {side === "after" ? (
        opt.kind === "ours" ? (
          <Card tone="warn">
            <H2>{opt.title}</H2>
            <Fact label="Основа" value={base.title} />
            {opt.folder ? <Fact label="Где лежит" value={opt.folder} /> : null}
            {OURS_IMAGES[opt.id] ? (
              <View style={{ gap: 8 }}>
                <H2>Было и стало</H2>
                <Muted>Тексты настоящие, из ресурсов прошивки. Раскладка схематична: это не снимок экрана машины.</Muted>
                {OURS_IMAGES[opt.id].map((im) => (
                  <View key={im.title} style={{ gap: 6 }}>
                    <Muted>{im.title}</Muted>
                    <Image source={im.src} style={{ width: "100%", aspectRatio: 1.9, borderRadius: 12 }} resizeMode="contain" />
                  </View>
                ))}
              </View>
            ) : null}
            <H2>Что изменено</H2>
            {(opt.changes ?? []).map((c) => (
              <Body key={c}>• {c}</Body>
            ))}
            <H2>Не проверено</H2>
            {(opt.notChecked ?? []).map((c) => (
              <Muted key={c}>• {c}</Muted>
            ))}
          </Card>
        ) : (
          <Card tone="warn">
            <H2>Здесь пока ничего нет</H2>
            <Body>Эту прошивку мы не меняли.</Body>
            {oursOfBase.length ? <Muted>{`Наши версии на её основе: ${oursOfBase.map((o) => o.title).join("; ")}. Выберите их в списке выше.`}</Muted> : <Muted>Как только появится наша сборка на её основе, она будет показана здесь рядом с заводской.</Muted>}
          </Card>
        )
      ) : !base.detailed ? (
        <>
          <Card>
            <H2>{base.title}</H2>
            <Muted>{base.subtitle}</Muted>
            {base.about.map((t) => (
              <Body key={t}>• {t}</Body>
            ))}
          </Card>
          <Card tone="warn">
            <H2>Что внутри, пока не известно</H2>
            <Body>Какие приложения, язык и экран у этого пакета, мы не разбирали. Сравнить его с разобранным дампом нельзя, поэтому «как выглядит» здесь не показано.</Body>
          </Card>
        </>
      ) : (
        <>
          {opt.kind === "ours" ? <Badge text={`Так выглядит заводская основа: ${base.title}. Что изменено в нашей версии, смотрите во вкладке «После».`} tone="accent" /> : null}
          <Card>
            <H2>Главный экран</H2>
            <Muted>Нажмите на режим вождения, чтобы увидеть его фон.</Muted>
            <View onLayout={(e) => setBoxW(e.nativeEvent.layout.width)} style={{ width: "100%" }}>
            {previewW > 0 ? (
            <View testID="compare-preview" style={{ width: previewW, height: previewH, borderRadius: 12, overflow: "hidden", backgroundColor: "#000", alignSelf: "center" }}>
              <Image source={BACKGROUNDS[mode]} style={{ width: previewW, height: previewH }} resizeMode="cover" />
              {mode !== "main" ? (
                <Image source={CAR_IMAGE} style={{ position: "absolute", width: previewW * 0.5, height: (previewW * 0.5 * 500) / 1162, left: previewW * 0.41, bottom: previewH * 0.2 }} resizeMode="contain" />
              ) : null}
            </View>
            ) : null}
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {car.modes.map((m) => (
                <Pressable
                  key={m.id}
                  testID={`mode-${m.id}`}
                  accessibilityRole="button"
                  onPress={() => setMode(m.id)}
                  style={{ paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: mode === m.id ? colors.accent : colors.border, backgroundColor: mode === m.id ? colors.cardAlt : "transparent" }}
                >
                  <Text style={{ color: colors.text, fontSize: 13 }}>{m.label}</Text>
                </Pressable>
              ))}
            </View>
          </Card>

          <Card>
            <H2>Заводская прошивка</H2>
            <Fact label="Что это" value={car.firmware.name} />
            <Fact label="Платформа" value={`${car.firmware.platform}, ${car.firmware.android}`} />
            <Fact label="Версия сборки" value={`${car.firmware.build}, ${car.firmware.date}`} />
            {car.facts.map((f) => (
              <Fact key={f.label} label={f.label} value={f.value} />
            ))}
            <Muted>{car.firmware.sourceNote}</Muted>
          </Card>

          <Card tone="warn">
            <H2>Чего в ней нет</H2>
            {car.missing.map((m) => (
              <Body key={m}>• {m}</Body>
            ))}
          </Card>

          {car.appGroups.map((g) => (
            <Card key={g.title}>
              <H2>{g.title}</H2>
              {g.apps.map((a) => (
                <View key={a.pkg} style={{ flexDirection: "row", alignItems: "baseline", gap: 12, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <Body style={{ flex: 1 }}>{a.what}</Body>
                  <Muted style={{ width: 190, fontFamily: "monospace", textAlign: "right" }}>{a.pkg}</Muted>
                </View>
              ))}
            </Card>
          ))}

          <Card>
            <H2>Что здесь не проверено</H2>
            {car.notChecked.map((n) => (
              <Muted key={n}>• {n}</Muted>
            ))}
          </Card>
        </>
      )}
    </>
  );
}
