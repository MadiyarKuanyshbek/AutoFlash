# Скачанные прошивки GAC и Changan: что внутри и для чего

Составлено разбором содержимого архивов 7-Zip (оглавление и текстовые файлы внутри). Образы `system` и `vendor` внутри не распаковывались, поэтому
версии приложений и содержимое самой системы здесь не описаны. Совместимость с конкретной машиной не проверена ни у одного файла.
У всех файлов: SHA-256 совпал с опубликованным на Яндекс.Диске, архив целый, Defender угроз не нашёл.

## GAC GS8 II (штатное ГУ, платформа AC8x, Android 9)

| Файл | Что внутри | Для чего |
|---|---|---|
| `update.zip` (CarPlay, комплектация GL) | Блочное обновление Android 9: `system.new.dat.br`, `vendor.new.dat.br`, boot, kernel, lk, recovery, trustzone, dtb, vdec, viss, hsm. Сборка `yftech/full_ac8x_a60_a`, 21.11.2024, устройство `CBIHU12` | Обновление ГУ GS8 II (ноябрь 2024) для комплектации GL |
| `update.zip` (GPS+CarPlay, кроме GL) | То же, сборка `yftech/full_ac8x_a60_b` | То же для остальных комплектаций |
| `update.zip` из `Upgrade_Luote` | A/B-пакет `payload.bin` (811 МБ), сборка `autochips/full_ac8x_demo`, 02.09.2024, **ключи test-keys** | Обновление платформы Autochips AC8015. Подписан тестовыми ключами: это не заводская подпись |
| `24款GS8 20231206.zip` | Внутри один `Upgrade_Luote\update.zip` (806 МБ) и пустой `LUOTE_A60.txt` | Прошивка от 06.12.2023 для GS8 2024 модельного года |
| `GS8 20231224.rar` | Та же структура, `update.zip` 806 МБ | Прошивка от 24.12.2023 |

## Changan CS55 Plus (штатное ГУ, MediaTek mt6771, Android 9)

| Файл | Что внутри | Для чего |
|---|---|---|
| `V5.7.rar` | `HuOs\update.zip` (1,1 ГБ, версия `SWC.203.DEBUG_20231115_HIGH.CAR_Y`) и `HuMcu\McuAppUpdate.img` (MCU `C.5.7H`) | Обновление ГУ и микроконтроллера (MCU) до 5.7 |
| `v5.9.zip` | `HuOs\update.zip` (1,15 ГБ, `SWC.203O.000018_20240327_HIGH.Car_Y`) и MCU `C.5.9H` | Обновление ГУ и MCU до 5.9 (март 2024) |
| `backup system CS55plus.rar` | Копия папок `/system` (5459 файлов): AutoNavi, WebView, IflytekSpeechHMI, EryaVLink, Settings, framework | Резервная копия системы CS55 Plus: вернуть заводские приложения и файлы |

## Changan CS35 Plus (1G): **нештатная** магнитола (FYT/Lsec, Unisoc, Android 10)

| Файл | Что внутри | Для чего |
|---|---|---|
| `…TOPPAL_UI17423_20220204…rar` (1280x720) | `6315_1.zip`, `AllAppUpdate.bin`, `lsec6315update`, `config.txt`. Платформа `ums512_1h10` | Прошивка для Android-магнитол TOPPAL/FYT, установленных вместо штатной. **Не заводская Changan** |
| `…Tomiko_UI5…20220707…rar` (600p/720p) | `6315_1.zip`, `6316_1.zip`, `AllAppUpdate.bin`, папки `OEM` и `VaudioShow` | То же для экранов 600p и 720p. В `config.txt` уже язык ru, Москва, Яндекс Навигатор по умолчанию |

## Changan: русификация

`ChanganModRU 2.2.rar` (Changan UNI-Z, UNI-V, CS55 Plus, CS75 Pro, CS75 Plus): набор приложений (Яндекс Навигатор, Яндекс ключ, ВК, YouTube, RuStore, Gkey), русские речевые ресурсы iFlytek и программа `ChanganModRU.exe` для компьютера.
В архиве два Windows-файла (`ChanganModRU.exe`, `USBDeview.exe`), поэтому вердикт «подозрительно». Defender угроз не нашёл. Запускать только на отдельном компьютере.

## Changan Hunter Plus (штатное ГУ, A/B)

| Файл | Что внутри | Для чего |
|---|---|---|
| `all_update_CA.22.01.MH.00130.R02_20240606.zip` | `payload.bin` (1,07 ГБ, заголовок `CrAU`), `mcu.bin` (1 МБ) | Дилерская прошивка №130 от 06.06.2024 с русификацией для ГУ и MCU. Сервисные коды ГУ: 999999 / 000000 / 147753 |

Проверено: SHA-256 совпал с Яндекс.Диском, архив целый, Defender чисто, `payload.bin` (размер и SHA-256) совпал с `payload_properties.txt`, MD5 `mcu.bin` совпал.

## Добавлено 2026-12-07 (поиск по 4PDA)

**GAC GS8 II: полный дамп ГУ V3.1 от 2024-08-31** (`system_a/b`, `vendor_a/b`, `backup`, ядро, recovery и др., около 10 ГБ; тема 4PDA 1093042). SHA-256 совпал с Яндекс.Диском, Defender чисто. `system_a.bin` читается как ext4; в `build.prop`: `full_ac8x_demo-userdebug 9`, `test-keys`, сборка 2024-09-02 (userdebug: вероятно, доступен `adb root`; на машине не проверялось).

**Changan CS35 Plus 1G (Freescale i.MX6, Android 4.4), заводские пакеты** (тема 4PDA 1062186). У всех: SHA-256 совпал, архив целый, Defender чисто, MD5 внутреннего `update.zip` совпал.

| Пакет | Версия OS |
|---|---|
| `CS35PLUS_190823.rar` | OS_S111-3.0_TX_V1.03-190823, MCU S111_200_20190816, плюс SoundData и TBOX |
| `CS35Plus_190823.zip` | OS_S111-3.0_GD_V1.01-190823 |
| `FotaUpgrade.zip` | OS_S111HW-3.0_V1.01-20191203 |
| `2020.02.18 FotaUpgrade.rar` | OS_S111HW-3.0_V1.01-20191217 |
| `2020.10.27 CS35PLUS(S111)…Beta.zip` | OS_S111HW-3.0_V1.01-20201014, исправлен сбой часов |

**Changan CS75 (FL): `IncallUpgrade_CS75_20190911.rar`**: OS V1.3.6-20190911, MCU V1.0.0-20190823, SoundData и TBOX. MD5 `update.zip` и `McuAppUpdate.img` совпали.

Это старые поколения ГУ. Современных публичных пакетов для UNI-K, UNI-V, X5 Plus, CS75 Plus 2022+, CS35 Max, GS4, GS3, Empow, M8 не найдено (на официальном сайте Changan раздел обновления убран; остальное только платные прошивки).

## Чего ещё нет

Публичных прошивок не найдено для: X5 Plus, CS75 Plus, CS35 Max, UNI-K, UNI-V, Alsvin, Eado, GAC GS4, GS3, Empow, M8. Платные пакеты не использовались.
Путь пополнения: полная копия системы с машины клиента (глубокая копия по ADB), дилерские файлы.

## Что в этих прошивках можно менять

- **Приложения и язык.** Это подтверждено содержимым. В `config.txt` магнитол TOPPAL: язык, часовой пояс, навигация по умолчанию. Мод ChanganModRU ставит приложения и речевые пакеты.
- **MCU.** У CS55 Plus MCU идёт отдельным файлом `McuAppUpdate.img`, то есть обновляется отдельно от системы.
- **Менять образы `system`/`vendor` и подписанные пакеты** без распаковки и пересборки нельзя. Заводские пакеты подписаны. Пакет GS8 из `Upgrade_Luote` подписан тестовыми ключами.
- **Что именно улучшать**, пока не проверено: распаковка `system`/`vendor` ещё не сделана.

## Проверка внутренностей (нестандартные проверки, 2026-12-07)

Внутренние образы не прошивались и не запускались: читались из временной папки.

- **GS8 II, 2 пакета «блочного» типа:** `system.new.dat.br` и `vendor.new.dat.br` распаковываются без ошибок, число блоков не превышает размера раздела из `transfer.list`; `boot.img` и `recovery.img` имеют заголовок Android.
- **GS8 II, 3 пакета A/B (Upgrade_Luote, 06.12.2023, 24.12.2023):** `payload.bin` имеет заголовок `CrAU`, размер и SHA-256 совпали с `payload_properties.txt`.
- **CS55 Plus v5.7 и v5.9:** MD5 внутреннего `update.zip` и `McuAppUpdate.img` совпал с `md5.txt`, внутренний `update.zip` проходит проверку целостности 7-Zip.
- **Не проверено:** содержимое файловых систем внутри `system`/`vendor` (приложения, настройки), совместимость с конкретной машиной, криптографическая подпись пакетов.

## Заражённые файлы (удалены 2026-12-07 по решению владельца)

- `EXEED.zip` (2,5 ГБ): набор для Exeed TXL, три `update.zip` по ~700 МБ, приложения; Defender нашёл Android-рекламу (Adware:AndroidOS/Cimsci). Не относится к GAC и Changan.
- `mtk client 2.0 fast mod.rar` (200 МБ): набор MTKclient для Windows (Python, драйверы MediaTek), `Bypass.exe` помечен как PUA. Для чипов MediaTek (CS55 Plus, mt6771) нужен оригинальный открытый MTKclient, а не этот мод.
