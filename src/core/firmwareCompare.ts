// Данные экрана «До и после» для прошивок ГУ.
// «До» — это то, что реально найдено внутри заводской прошивки (разобрано из файлов). «После» пока пустое:
// пока мы ничего не улучшили и не изменили, приложение ничего не обещает и не показывает.

export type DriveMode = { id: string; label: string };

export type AppGroup = { title: string; apps: { pkg: string; what: string }[] };

export type FirmwareOption = {
  id: string;
  kind: "stock" | "ours";
  title: string;
  /** Короткая строка под названием: дата, сборка. */
  subtitle: string;
  /** Что известно о пакете (по файлам). */
  about: string[];
  /** true: пакет разобран, подробности (приложения, данные) есть в полях машины; false: только то, что видно по названию и заголовкам. */
  detailed: boolean;
  /** Для нашей сборки: id заводской прошивки, на которой она сделана. */
  baseId?: string;
  folder?: string;
  changes?: string[];
  notChecked?: string[];
};

export type CompareCar = {
  id: string;
  make: string;
  model: string;
  title: string;
  years: string;
  firmware: { name: string; date: string; platform: string; android: string; build: string; sourceNote: string };
  /** Режимы главного экрана: фоновые картинки и машина — настоящие файлы из прошивки (подключаются в экране). */
  modes: DriveMode[];
  facts: { label: string; value: string }[];
  /** Чего в заводской прошивке НЕТ (проверено по списку файлов системы). */
  missing: string[];
  appGroups: AppGroup[];
  notChecked: string[];
  /** Все прошивки этой машины, которые можно выбрать: заводские пакеты и наши изменённые сборки. */
  options: FirmwareOption[];
};

export const GS8_II: CompareCar = {
  id: "gac-gs8-ii",
  make: "GAC",
  model: "GS8 II",
  title: "GAC GS8 II",
  years: "примерно 2022–2025 (по датам прошивок)",
  firmware: {
    name: "Полный дамп ГУ V3.1 от 2024-08-31",
    date: "сборка 2024-09-02",
    platform: "Autochips AC8015",
    android: "Android 9",
    build: "full_ac8x_demo, userdebug, test-keys",
    sourceNote: "Дамп с 4PDA (тема штатного ГУ GS8 II). Файлы лежат в «11 Прошивки по машинам\\GAC\\GS8 II\\Дамп ГУ V3.1».",
  },
  modes: [
    { id: "main", label: "Главный экран" },
    { id: "normal", label: "Нормальный" },
    { id: "eco", label: "Эко" },
    { id: "sport", label: "Спорт" },
    { id: "snow", label: "Снег" },
    { id: "sand", label: "Песок" },
    { id: "mud", label: "Грязь" },
  ],
  facts: [
    { label: "Система", value: "Android 9 (SDK 28), патч безопасности 2018-08-05" },
    { label: "Язык по умолчанию", value: "английский (en-US): первая строка ro.product.locale; русский перевод в ZH-приложениях есть" },
    { label: "Часовой пояс по умолчанию", value: "Asia/Riyadh (UTC+3): на 2 часа отстаёт от Казахстана" },
    { label: "Плотность экрана", value: "160 dpi" },
    { label: "Тип сборки", value: "тестовая (userdebug, test-keys): вероятно, доступен adb root" },
    { label: "Лаунчер", value: "ZHLauncher (родной, режимы вождения с картинкой машины)" },
    { label: "Приложений в системе", value: "99 приложений (APK) в system/app и system/priv-app" },
  ],
  missing: [
    "Навигатор для Казахстана: есть китайская Karta Auto (com.kartatech.kartaauto.roctec.gac60ui), карты Казахстана не проверены; Яндекс Навигатора нет",
    "Яндекс Музыка, YouTube, RuStore, Google Play",
    "Android Auto и приложения для беспроводной проекции смартфона (есть только EasyConnect)",
  ],
  appGroups: [
    { title: "Главный экран и оболочка", apps: [
      { pkg: "ZHLauncher", what: "главный экран" },
      { pkg: "ZHSystemUI", what: "панели и шторка" },
      { pkg: "WallpaperCropper", what: "обои" },
      { pkg: "ScreenSaver", what: "заставка" },
    ] },
    { title: "Медиа", apps: [
      { pkg: "ZHRadio", what: "радио" },
      { pkg: "ZHDab", what: "цифровое радио DAB" },
      { pkg: "ZHMusic", what: "музыка" },
      { pkg: "ZHVideo", what: "видео" },
      { pkg: "AtcGallery2", what: "галерея" },
      { pkg: "SoundRecorder", what: "диктофон" },
    ] },
    { title: "Телефон", apps: [
      { pkg: "CarDialerApp", what: "звонки" },
      { pkg: "ZHBluetooth", what: "Bluetooth" },
      { pkg: "CarMessengerApp", what: "сообщения" },
      { pkg: "Contacts", what: "контакты" },
    ] },
    { title: "Машина", apps: [
      { pkg: "ZHAc", what: "климат" },
      { pkg: "CarHvacApp", what: "климат (системный)" },
      { pkg: "MyCar", what: "моя машина" },
      { pkg: "DriveControl", what: "режимы вождения" },
      { pkg: "ZHCanService", what: "связь по шине CAN" },
      { pkg: "MeterController", what: "панель приборов" },
      { pkg: "AVMPlayer", what: "камеры, круговой обзор" },
      { pkg: "ZHTbox", what: "модуль связи TBOX" },
      { pkg: "ZHUserManual", what: "руководство пользователя" },
    ] },
    { title: "Настройки и обновление", apps: [
      { pkg: "ZHSettings", what: "настройки" },
      { pkg: "AtcCarSettings", what: "настройки машины" },
      { pkg: "ZHOTAUpdate", what: "обновление по воздуху" },
      { pkg: "SystemUpdater", what: "системное обновление" },
      { pkg: "PersonalCenter", what: "личный кабинет" },
    ] },
    { title: "Сервис и прочее", apps: [
      { pkg: "FactoryTools", what: "заводские инструменты" },
      { pkg: "AtcEngineerMode", what: "инженерное меню" },
      { pkg: "AtcBrowser", what: "браузер" },
      { pkg: "EStrongs", what: "файловый менеджер ES" },
      { pkg: "WWEasyConnect.ZHKJ05", what: "проекция смартфона EasyConnect" },
    ] },
  ],
  options: [
    {
      id: "dump-v31",
      kind: "stock",
      title: "Полный дамп ГУ V3.1",
      subtitle: "2024-08-31 · сборка 2024-09-02 · Android 9",
      about: ["Все разделы головного устройства (system, vendor, ядро, recovery): образ с живой машины с 4PDA.", "Разобран: приложения, язык, режимы экрана ниже."],
      detailed: true,
    },
    {
      id: "ota-0902",
      kind: "stock",
      title: "Обновление ГУ (OTA A/B)",
      subtitle: "2024-09-02 · Autochips AC8015 (test-keys)",
      about: ["Пакет обновления в формате A/B, дата та же, что у сборки дампа V3.1.", "Образы внутри пакета с дампом побайтно не сверяли."],
      detailed: false,
    },
    {
      id: "ota-1206",
      kind: "stock",
      title: "Прошивка ГУ (OTA A/B), Luote A60",
      subtitle: "2023-12-06 · GS8 2024 модельного года",
      about: ["Внутри Upgrade_Luote/update.zip (806 МБ), подписан тестовыми ключами.", "payload.bin с заголовком CrAU, размер и SHA-256 совпали с payload_properties.txt."],
      detailed: false,
    },
    {
      id: "ota-1224",
      kind: "stock",
      title: "Прошивка ГУ (OTA A/B), Luote A60",
      subtitle: "2023-12-24",
      about: ["Та же структура, что у пакета от 06.12.2023: update.zip 806 МБ.", "payload.bin проверен: размер и SHA-256 совпали."],
      detailed: false,
    },
    {
      id: "ota-1121-a",
      kind: "stock",
      title: "Обновление ГУ с CarPlay, комплектация GL",
      subtitle: "2024-11-21 · сборка a60_a",
      about: ["Блочное обновление Android 9 (system.new.dat.br, vendor.new.dat.br, ядро, recovery и др.), устройство CBIHU12.", "Распаковывается без ошибок, число блоков не больше размера раздела."],
      detailed: false,
    },
    {
      id: "ota-1121-b",
      kind: "stock",
      title: "Обновление ГУ с CarPlay, кроме комплектации GL",
      subtitle: "2024-11-21 · сборка a60_b",
      about: ["Тот же формат, что у a60_a, для остальных комплектаций.", "Распаковывается без ошибок."],
      detailed: false,
    },
    {
      id: "v4",
      kind: "ours",
      baseId: "dump-v31",
      title: "v4: русский язык (исправленный перевод), время Казахстана, RuStore, NewPipe",
      subtitle: "наша сборка на основе дампа V3.1",
      about: ["Образы system_a и system_b: русский язык по умолчанию, исправленные русские надписи в 8 системных приложениях, часовой пояс UTC+5, RuStore и NewPipe."],
      detailed: true,
      folder: "13 Изменённые (наши)/GAC GS8 II/v4 Русский язык, время Казахстана, RuStore, NewPipe",
      changes: [
        "Язык по умолчанию: обе строки ro.product.locale (en-US и zh-CN) заменены на ru-RU, потому что действует первая.",
        "Исправлен русский перевод в 8 системных приложениях (52 строки): в настройках Wi‑Fi 29 китайских надписей, главный экран (июль, декабрь, «Подробнее», «Время прибытия», «Готово», «Нет вызовов» и др.), ZHVideo, ZHLogic, ZHMusic, DriveControl, ZHUserManual, PersonalCenter. Правится только таблица строк, код и картинки приложений байт в байт прежние; подпись та же платформенная, что у оригинала. Для каждого слота A и B взяты его собственные версии приложений.",
        "Часовой пояс: Asia/Riyadh (UTC+3, на 2 часа раньше Казахстана) заменён на Asia/Aqtobe (UTC+5). Asia/Almaty нельзя: в таблице часовых поясов прошивки (tzdata2018e) это UTC+6, а с 2024 года Казахстан на UTC+5.",
        "Добавлен RuStore 1.116.0.1 (из него ставятся Яндекс Навигатор, Яндекс Музыка, 2ГИС) и NewPipe 0.29.3 (YouTube без сервисов Google), с нативными библиотеками arm64.",
        "Навигация без интернета для Казахстана: OsmAnd 5.4.11 и карта Kazakhstan_asia_2 от 2026-12-01 ставятся из приложения AutoFlash одной кнопкой (в образ не вшиты: карта 600 МБ).",
        "Файловая система обоих образов проверена e2fsck без ошибок; 16 из 16 заменённых APK в образах совпали по хешу с проверенными; сток не тронут (29 из 29 хешей).",
      ],
      notChecked: [
        "На машине не ставилось: загрузку не проверяли. В дампе нет раздела vbmeta и AVB-подписей у system, fstab без verify, поэтому проверка целостности не обнаружена, но живой машиной это не подтверждено.",
        "Если язык и часовой пояс уже сохранены в данных машины, значения по умолчанию их не заменят: в приложении есть кнопка «Русский язык и время Казахстана на магнитоле» (нужен root).",
        "Покажет ли ZHLauncher значки RuStore, NewPipe и OsmAnd на главном экране, не проверено.",
        "OsmAnd и карта проверены по хешам и размеру и тестами установки на имитации; на настоящей магнитоле не запускались. Голосовые подсказки OsmAnd требуют разового скачивания русского голоса.",
        "Яндекс Навигатор, Яндекс Музыка, 2ГИС в прошивку не вшиты: официальных APK вне магазинов получить не удалось, ставятся из RuStore.",
        "Google Play и Сервисы Google не добавлены.",
        "Публичные тестовые ключи подписи системных приложений сохранены: замена без стенда может сделать устройство неработоспособным.",
        "Остаются китайские надписи у EasyConnect (около 28, QR-подсказки) и в названиях языков «简体中文»/«繁体中文» (так и должно быть). Английский интерфейс ZHSettings (Wi‑Fi) по-прежнему китайский: правил только русский.",
        "Слот B в заводском дампе старше слота A (2023-09-25 против 2024-09-02).",
      ],
    },
    {
      id: "v5",
      kind: "ours",
      baseId: "ota-1121-a",
      title: "v5: платформа A60 (ноябрь 2024, CarPlay): русский язык, время Казахстана, RuStore, NewPipe",
      subtitle: "наша сборка на основе заводских обновлений 2024-11-21 (a60_a и a60_b)",
      about: ["Два образа system: для комплектации GL (a60_a) и для остальных (a60_b). Устройство CBIHU12."],
      detailed: true,
      folder: "13 Изменённые (наши)/GAC GS8 II/v5 A60 CarPlay 2024-11 Русский язык, время Казахстана, RuStore, NewPipe",
      changes: [
        "Язык по умолчанию: ro.product.locale=ru-RU, persist.sys.language=ru, persist.sys.country=RU (в заводской сборке стояли en-US и zh/CN, то есть по умолчанию был китайский).",
        "Часовой пояс: Asia/Shanghai заменён на Asia/Aqtobe (UTC+5, Казахстан).",
        "Добавлены RuStore 1.116.0.1 и NewPipe 0.29.3 (с библиотеками arm64).",
        "В приложениях YFHome, YFSystemUI, YFCarSettings, YFMyCar русский язык есть в самой прошивке; тексты приложений не правились.",
        "Файловая система обоих образов проверена e2fsck без ошибок; изменён только build.prop и добавлены 2 приложения.",
      ],
      notChecked: [
        "На машине не ставилось, загрузку не проверяли.",
        "Системные приложения этой платформы подписаны закрытыми ключами производителя (разными у a60_a и a60_b), поэтому тексты в них править нельзя: перевод остаётся заводским. ATCSettings и AtcCarSettings содержат только китайский язык.",
        "Образ a60_b рассчитан на раздел около 2,23 ГиБ, у заводского дампа V3.1 раздел system 2 ГиБ: подходит ли он вашей машине, надо смотреть на ней.",
        "Подходит ли платформа A60 (CBIHU12) вашей машине, не подтверждено: у дампа V3.1 устройство ac8x_demo.",
        "Яндекс-приложения, Google Play и карта OsmAnd в образ не вшиты.",
      ],
    },
  ],
  notChecked: [
    "Это не снимок экрана работающей машины. Картинки (фоны режимов и машина) настоящие, взяты из файлов прошивки, но расположение плиток на экране не воспроизведено.",
    "Названия приложений даны по именам пакетов, русские подписи в интерфейсе машины могут отличаться.",
    "Версия на конкретной машине может отличаться от дампа.",
  ],
};

export const COMPARE_CARS: CompareCar[] = [GS8_II];

/** Есть ли для машины разобранная заводская прошивка (тогда вкладка «Экран магнитолы» показывает её). */
export function compareFor(make: string, model: string): CompareCar | undefined {
  return COMPARE_CARS.find((c) => c.make === make && c.model === model);
}
