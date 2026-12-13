import { router, usePathname } from "expo-router";
import { Button, Empty, Screen } from "../ui/kit";

/** Неизвестный адрес (устаревшая ссылка, опечатка): вместо английской заглушки Expo Router предлагаем вернуться на главную вкладку. */
export default function NotFound() {
  const path = usePathname();
  return (
    <Screen>
      <Empty title="Такой страницы нет" hint={`Адрес «${path}» не найден. Вернитесь на главную вкладку.`} />
      <Button title="На главную" onPress={() => router.replace("/")} />
    </Screen>
  );
}
