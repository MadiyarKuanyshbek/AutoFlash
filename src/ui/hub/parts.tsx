import { Pressable, Text, View } from "react-native";
import { colors } from "../kit";

/** Переключатели-«таблетки» для выбора одного из нескольких вариантов. */
export function Chips<T extends string>({ items, value, onPick, testPrefix }: { items: readonly (readonly [T, string])[]; value: T | null; onPick: (v: T) => void; testPrefix?: string }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {items.map(([k, label]) => (
        <Pressable
          key={k}
          testID={testPrefix ? `${testPrefix}-${k}` : undefined}
          accessibilityRole="button"
          onPress={() => onPick(k)}
          style={{ paddingVertical: 9, paddingHorizontal: 12, borderRadius: 10, backgroundColor: value === k ? colors.accent : colors.card, borderWidth: 1, borderColor: colors.border, maxWidth: "100%" }}
        >
          <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export const when = (at: number) => new Date(at).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const size = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)} ГБ` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} МБ` : `${Math.max(1, Math.round(n / 1e3))} КБ`);
