# Changan Hunter Plus: разбор заводской прошивки №130 и сборка v1

Источник: «Обновление ГУ и MCU (OTA A-B) — прошивка №130 (CA.22.01.MH.00130.R02 от 2024-06-06)». Всё ниже получено из файлов; на машине не проверялось.

## Платформа
- MediaTek `spm8666p2_64_car` (alps), Android 9, патч безопасности 2022-01-05, arm64 (zygote64_32), userdebug, dev-keys.
- Формат: полный A/B `payload.bin` (system 3 ГиБ, vendor 1 ГиБ, boot 17,8 МиБ, md1img, lk, tee, preloader и др.) + отдельный `mcu.bin`.
- Приложения CA_Launcher, CA_music, CA_navigator, CA_browser, Settings, SystemUI подписаны ключами Changan (не AOSP): тексты править нельзя. Русский язык в лаунчере, настройках, SystemUI, музыке и браузере есть (в лаунчере 75 языков).
- В стоке: `ro.product.locale=en-US`, часового пояса по умолчанию в build.prop нет.

## dm-verity
`/verity_key` = публичный тестовый ключ AOSP, метаданные verity в хвосте раздела system. `tools/verity_resign.py` воспроизводит заводское дерево и корневой хеш (e02074e9…) байт в байт.

## v1
Рецепт `tools/gs8-recipes/hunter-v1.json`, затем `verity_resign --resign`: язык ru-RU, ru/RU, пояс Asia/Aqtobe, RuStore, NewPipe; vendor и boot без изменений для комплекта.

## Не проверено
Загрузка на машине, root/adb, размеры разделов, работа добавленных приложений, версия прошивки на вашей машине.
