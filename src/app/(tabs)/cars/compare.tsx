import { useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { COMPARE_CARS } from "../../../core/firmwareCompare";
import { Badge, Body, Card, H2, Muted, Row, Screen, colors } from "../../../ui/kit";

// Картинки — настоящие файлы из заводской прошивки GS8 II (ZHLauncher.apk).
const BACKGROUNDS: Record<string, number> = {
  main: require("../../../../assets/gs8/bg_main.jpg"),
  normal: require("../../../../assets/gs8/bg_normal.jpg"),
  eco: require("../../../../assets/gs8/bg_eco.jpg"),
  sport: require("../../../../assets/gs8/bg_sport.jpg"),
  snow: require("../../../../assets/gs8/bg_snow.jpg"),
  sand: require("../../../../assets/gs8/bg_sand.jpg"),
  mud: require("../../../../assets/gs8/bg_mud.jpg"),
};
const CAR_IMAGE: number = require("../../../../assets/gs8/car.png");

type Side = "before" | "after";

export default function CompareScreen() {
  const car = COMPARE_CARS[0];
  const [side, setSide] = useState<Side>("before");
  const [mode, setMode] = useState("main");
  const [boxW, setBoxW] = useState(0);
  const previewW = Math.max(0, Math.min(boxW, 720));
  const previewH = Math.round((previewW * 9) / 16);

  return (
    <Screen>
      <H2>{car.title}</H2>
      <Muted>Годы: {car.years}</Muted>

      <View style={{ flexDirection: "row", gap: 8 }}>
        {(["before", "after"] as Side[]).map((k) => (
          <Pressable
            key={k}
            testID={`compare-${k}`}
            accessibilityRole="button"
            onPress={() => setSide(k)}
            style={{
              flex: 1,
              paddingVertical: 12,
              borderRadius: 12,
              borderWidth: 1,
              alignItems: "center",
              borderColor: side === k ? colors.accent : colors.border,
              backgroundColor: side === k ? colors.accent : "transparent",
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "700", fontSize: 15 }}>{k === "before" ? "До (заводская)" : "После (наша)"}</Text>
          </Pressable>
        ))}
      </View>

      {side === "after" ? (
        <Card tone="warn">
          <H2>Здесь пока ничего нет</H2>
          <Body>Мы ещё не меняли и не улучшали прошивку GS8 II. Как только появится наша сборка, этот экран покажет, как она выглядит, рядом с заводской.</Body>
          <Muted>Сейчас вкладка «До» — это точка отсчёта, с которой мы будем сравнивать.</Muted>
        </Card>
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
            <Row label="Что это" value={car.firmware.name} />
            <Row label="Платформа" value={`${car.firmware.platform}, ${car.firmware.android}`} />
            <Row label="Сборка" value={`${car.firmware.build}, ${car.firmware.date}`} />
            <Muted>{car.firmware.sourceNote}</Muted>
            {car.facts.map((f) => (
              <Row key={f.label} label={f.label} value={f.value} />
            ))}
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
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {g.apps.map((a) => (
                  <View key={a.pkg} style={{ gap: 2, minWidth: 150, flexGrow: 1, flexBasis: 150 }}>
                    <Body>{a.what}</Body>
                    <Muted>{a.pkg}</Muted>
                  </View>
                ))}
              </View>
            </Card>
          ))}

          <Card>
            <Badge text="Что здесь не проверено" tone="muted" />
            {car.notChecked.map((n) => (
              <Muted key={n}>• {n}</Muted>
            ))}
          </Card>
        </>
      )}
    </Screen>
  );
}
