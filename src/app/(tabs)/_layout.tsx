import { Tabs, router } from "expo-router";
import { Text, useWindowDimensions, View } from "react-native";
import { useSession } from "../../session";
import { colors } from "../../ui/kit";

const icon = (glyph: string) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.55 }}>{glyph}</Text>;
  };

/** Пункты меню по порядку рабочего процесса мастера: подключился → увидел авто и данные → доработки → заказы. */
/** hasStack — у раздела свой вложенный стек (детали с кнопкой «Назад»), заголовок рисует он сам. */
const SCREENS = [
  { name: "index", title: "Подключение и прошивки", step: 1, glyph: "🔌" },
  { name: "interface", title: "Экран магнитолы", step: 2, glyph: "🖥️" },
  { name: "files", title: "Поиск файлов", step: 3, glyph: "🔎", hasStack: true },
  { name: "history", title: "История работ", step: 4, glyph: "📋" },
  { name: "hub", title: "Центр связи", step: 5, glyph: "📡" },
] as const;

export default function TabsLayout() {
  const { width } = useWindowDimensions();
  // На компьютере и планшете меню слева вертикально; на телефоне — снизу.
  const wide = width >= 820;
  const { connection } = useSession();
  const simulated = connection.status === "ready" && connection.kind === "demo";

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {simulated ? (
        <View testID="simulated-banner" style={{ backgroundColor: colors.warn, paddingVertical: 6, paddingHorizontal: 12 }}>
          <Text style={{ color: "#000", fontWeight: "800", textAlign: "center" }}>SIMULATED: все показанные значения тестовые, настоящая машина не подключена</Text>
        </View>
      ) : null}
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        sceneStyle: { backgroundColor: colors.bg },
        animation: "none",
        tabBarPosition: wide ? "left" : "bottom",
        tabBarVariant: wide ? "material" : undefined,
        tabBarLabelPosition: wide ? "beside-icon" : undefined,
        tabBarStyle: wide
          ? { backgroundColor: colors.card, borderRightColor: colors.border, borderRightWidth: 1, width: 320, minWidth: 320, maxWidth: 320 }
          : { backgroundColor: colors.card, borderTopColor: colors.border },
        tabBarItemStyle: wide ? { justifyContent: "flex-start", paddingHorizontal: 8, height: 46 } : undefined,
        tabBarLabelStyle: wide ? { fontSize: 14, fontWeight: "600", marginLeft: 4 } : undefined,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarActiveBackgroundColor: wide ? colors.cardAlt : undefined,
      }}
    >
      {/* Раздел «Блоки, библиотека и сохранённые копии»: открывается из первой вкладки, в меню его нет. */}
      <Tabs.Screen name="cars" options={{ tabBarButton: () => null, tabBarItemStyle: { display: "none", height: 0, width: 0, padding: 0, margin: 0 }, headerShown: false }} />
      {SCREENS.map((s) => (
        <Tabs.Screen
          key={s.name}
          name={s.name}
          options={{
            title: s.title,
            headerShown: !("hasStack" in s),
            tabBarLabel: wide ? `${s.step}. ${s.title}` : s.title,
            tabBarIcon: icon(s.glyph),
          }}
          // Вкладка со вложенными экранами открывается с начала (поиск), а не там, где остановились раньше.
          listeners={"hasStack" in s ? { tabPress: () => { setTimeout(() => router.dismissTo("/files"), 0); } } : undefined}
        />
      ))}
    </Tabs>
    </View>
  );
}
