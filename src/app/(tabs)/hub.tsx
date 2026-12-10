import { useState } from "react";
import { Compat } from "../../ui/hub/Compat";
import { Connections } from "../../ui/hub/Connections";
import { Library } from "../../ui/hub/Library";
import { Chips } from "../../ui/hub/parts";
import { Vehicles } from "../../ui/hub/Vehicles";
import { H1, Screen } from "../../ui/kit";

const SECTIONS = [
  ["connections", "Подключения"],
  ["vehicles", "Автомобили и блоки"],
  ["library", "Прошивки"],
  ["compat", "Совместимость"],
] as const;

export default function HubScreen() {
  const [section, setSection] = useState<(typeof SECTIONS)[number][0]>("connections");
  return (
    <Screen>
      <H1>Связь, автомобили и прошивки</H1>
      <Chips items={SECTIONS} value={section} onPick={setSection} testPrefix="hub" />
      {section === "connections" ? <Connections /> : null}
      {section === "vehicles" ? <Vehicles /> : null}
      {section === "library" ? <Library /> : null}
      {section === "compat" ? <Compat /> : null}
    </Screen>
  );
}
