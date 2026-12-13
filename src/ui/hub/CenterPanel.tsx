import { useState } from "react";
import { View } from "react-native";
import { Compat } from "./Compat";
import { Connections } from "./Connections";
import { Library } from "./Library";
import { Vehicles } from "./Vehicles";
import { Chips } from "./parts";
import { H2 } from "../kit";

const SECTIONS = [
  ["connections", "Подключения"],
  ["vehicles", "Автомобили и блоки"],
  ["library", "Прошивки"],
  ["compat", "Совместимость"],
] as const;

/** Бывшая отдельная вкладка «Центр связи»: теперь раскрывается внутри первой вкладки. */
export function CenterPanel() {
  const [section, setSection] = useState<(typeof SECTIONS)[number][0]>("connections");
  return (
    <View style={{ gap: 12 }}>
      <H2>Связь, автомобили и прошивки</H2>
      <Chips items={SECTIONS} value={section} onPick={setSection} testPrefix="hub" />
      {section === "connections" ? <Connections /> : null}
      {section === "vehicles" ? <Vehicles /> : null}
      {section === "library" ? <Library /> : null}
      {section === "compat" ? <Compat /> : null}
    </View>
  );
}
