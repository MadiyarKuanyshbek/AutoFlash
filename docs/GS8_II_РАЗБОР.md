# GAC GS8 II: разбор заводской прошивки и что в ней можно менять

Источник: полный дамп ГУ V3.1 (4PDA), сборка 2024-09-02. Машина: GAC GS8 II, примерно 2022–2025 (по датам прошивок). Всё ниже взято из файлов дампа; что НЕ проверялось на живой машине, помечено отдельно.

## Платформа
- Autochips AC8015, Android 9 (SDK 28), патч безопасности 2018-08-05.
- Слоты A/B: system_a / system_b по 2 ГиБ, ext4, system-as-root. Слот A собран 2024-09-02, слот B старше (2023-09-25).
- Сборка `full_ac8x_demo`, userdebug, test-keys, `ro.debuggable=1`.
- Приложения Zhonghong (ZH*) подписаны публичными тестовыми ключами AOSP (платформенный ключ на 74 APK, testkey на 17).

## Что за что отвечает (главное)
| Пакет | Назначение |
|---|---|
| ZHLauncher | главный экран, режимы вождения с картинкой машины |
| ZHSystemUI | панели, шторка |
| ZHSettings | настройки; список языков: English, Español, Português, Русский язык, 简体中文, 繁体中文 |
| ZHAc, CarHvacApp | климат |
| MyCar, DriveControl, ZHCanService, MeterController | машина, режимы вождения, шина CAN, приборка |
| AVMPlayer | камеры, круговой обзор |
| ZHTbox, ZHOTAUpdate, SystemUpdater | связь TBOX, обновление по воздуху |
| ZHRadio, ZHDab, ZHMusic, ZHVideo | медиа |
| CarDialerApp, ZHBluetooth, CarMessengerApp | телефон |
| WWEasyConnect.ZHKJ05 | проекция смартфона (EasyConnect) |
| Karta Auto (com.kartatech.kartaauto.roctec.gac60ui v2.47.01) | навигатор; карты Казахстана не проверены |
| FactoryTools, AtcEngineerMode | сервисные меню |

## Чего нет в стоке
Яндекс Навигатор, Яндекс Музыка, YouTube, RuStore, Google Play; Android Auto / беспроводная проекция кроме EasyConnect.

## Найденные недостатки
1. Android 9, патч 2018-08-05: десятки известных уязвимостей, WebView версии 79.
2. userdebug/test-keys, `ro.debuggable=1`: adb включён по умолчанию, без `ro.adb.secure`.
3. Публичные ключи подписи AOSP на системных приложениях: любой может подписать «системное» приложение.
4. Язык по умолчанию английский (первая строка `ro.product.locale=en-US` побеждает, строка zh-CN ниже не действует); часовой пояс Asia/Riyadh.
5. Встроенные китайские службы (EasyConnect, телеметрия, Bugly) без возможности отключить в интерфейсе.
6. Слоты A и B разных сборок.

## Что сделано: v2 (наша сборка)
Папка: `Documents\AutoFlash\13 Изменённые (наши)\GAC GS8 II\v2 Русский язык, время Алматы, RuStore`. Рецепт: `tools/gs8-recipes/v2.json`, сборка: `tools/gs8_build.py`.
- `ro.product.locale` (обе строки) → `ru-RU`.
- `persist.sys.timezone` Asia/Riyadh → Asia/Almaty.
- Добавлен RuStore в `system/app/RuStore`.
- Проверка e2fsck чистая, оригинал в «12 Сток (не менять)» не тронут.

## Не проверено
- Загрузка v2 на живой машине (verity/AVB).
- Сохранённый в /data язык/пояс может перекрыть значения по умолчанию.
- Покажет ли ZHLauncher значок RuStore.
- adb по Wi-Fi и root на реальном GS8; карты Казахстана в Karta Auto.

## Дальше (идеи, ещё не делались)
Обновление WebView, перепакованные ресурсы лаунчера (ключ платформы публичный, подпись возможна), логотип загрузки, голосовые подсказки, более новые официальные пакеты a60 с CarPlay. Запись в машину идёт только через неактивный слот A/B с проверкой хеша и откатом (панель «Root и запись в систему»).
