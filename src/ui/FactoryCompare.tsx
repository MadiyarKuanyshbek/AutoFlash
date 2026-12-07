import { useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import type { CompareCar } from "../core/firmwareCompare";
import { Body, Card, H2, Muted, colors } from "./kit";

/** Строка «название — значение»: названия в ровном столбце слева, значения выровнены по левому краю и переносятся. */
function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: "row", gap: 12, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <Muted style={{ width: 150 }}>{label}</Muted>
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
const CAR_IMAGE: number = require("../../assets/gs8/car.png");

/** Заводская прошивка машины: как выглядит, что внутри, чего нет. Сторона «после» пока пустая, пока мы ничего не изменили. */
export function FactoryCompare({ car, side }: { car: CompareCar; side: "before" | "after" }) {
  const [mode, setMode] = useState("main");
  const [boxW, setBoxW] = useState(0);
  const previewW = Math.max(0, Math.min(boxW, 720));
  const previewH = Math.round((previewW * 9) / 16);

  return (
    <>
      {side === "after" ? (
        car.ours.length === 0 ? (
          <Card tone="warn">
            <H2>Здесь пока ничего нет</H2>
            <Body>Мы ещё не меняли и не улучшали прошивку {car.model}. Как только появится наша сборка, этот экран покажет, как она выглядит, рядом с заводской.</Body>
          </Card>
        ) : (
          car.ours.map((o) => (
            <Card key={o.name} tone="warn">
              <H2>{o.name}</H2>
              <Fact label="Где лежит" value={o.folder} />
              {o.changes.map((c) => (
                <Body key={c}>• {c}</Body>
              ))}
              <H2>Не проверено</H2>
              {o.notChecked.map((c) => (
                <Muted key={c}>• {c}</Muted>
              ))}
            </Card>
          ))
        )
      ) : (
        <>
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
