# Shielded Runner: материалы для сдачи (категория Games & Entertainment)

Дедлайн: 20 декабря, 23:59 по Алматы.

## Перед сдачей (это делаете вы)

1. Код загружен в репозиторий github.com/raimgaz1/zcash-shielded-runner. Если он ещё приватный, сделать его публичным: Settings → General → Danger Zone → Change visibility → Public.
2. Скачать видео из Google Drive (папка «Ролики Claude», файл «Shielded Runner — demo (Zcash Build Weekend, Games).mp4») и выложить его в Telegram, в тему «Zcash Build Weekend Submissions», с текстом ниже.
3. Заполнить форму, закреплённую в той теме (ответы ниже).

## Текст поста для Telegram (RU)

Shielded Runner: честный ежедневный турнир по аркаде на Zcash

Категория: Games & Entertainment

75-секундный раннер в браузере: робот Зи собирает монеты и уворачивается от дронов-трекеров. Трасса генерируется из хеша блока Zcash, поэтому её никто не знает заранее и у всех она одна. В конце забега игра строит платёжный запрос ZIP-321 на shielded-адрес организатора, в зашифрованном мемо лежат счёт и все нажатия. Организатор проверяет каждый счёт повтором забега (фальшивый счёт сразу ловится) и выплачивает призы топ-3 одним мульти-платежом.

Без сервера, без аккаунтов, ключи не нужны. Только testnet. 10 тестов проходят.

Код (MIT): https://github.com/raimgaz1/zcash-shielded-runner
Музыка и графика свои.

## Telegram post (EN)

Shielded Runner: a provably fair daily arcade tournament on Zcash

Category: Games & Entertainment

A 75-second browser runner: Zee the robot grabs coins and dodges tracker drones. The track is generated from a Zcash block hash, so nobody knows it in advance and everyone plays the same one. At the end of a run the game builds a ZIP-321 payment request to the organizer's shielded address, with the score and the full input log in the encrypted memo. The organizer verifies every score by replaying the run (a fake score is caught at once) and pays the top 3 with one multi-payment.

No server, no accounts, no keys. Testnet only. 10 tests pass.

Code (MIT): https://github.com/raimgaz1/zcash-shielded-runner
Original art and music.

## Ответы для формы

- **Название проекта:** Shielded Runner
- **Основная категория:** Games & Entertainment
- **Команда:** Raim Gaziev (один участник)
- **Ссылка на репозиторий:** https://github.com/raimgaz1/zcash-shielded-runner
- **Хеш коммита:** 540b25aa15189c85de9c0bc6f4112ed998aaae9d
- **Видео:** ссылка на ваш пост в Telegram (появится после публикации)
- **Челлендж:** нет
- **Живая ссылка на демо (если спросят):** сайт на Render, который я создам, когда репозиторий станет публичным
- **Короткое описание (EN):** Shielded Runner is a daily arcade tournament with no server and no way to fake a score. Each round's track is generated from a Zcash block hash, the score and the full input log are submitted in the encrypted memo of a ZIP-321 payment to the organizer's shielded address, the organizer verifies every entry by deterministic replay, and the top 3 are paid with one ZIP-321 multi-payment.
- **Как используется Zcash (EN):** Block hashes as a public, unpredictable seed (SHA-256 of height and hash, one round per 1152 blocks). Shielded addresses and encrypted memos as a private submission channel: a score plus the whole replay fits in about 100-200 bytes of the 512-byte memo, and only the organizer's viewing key can read it. ZIP-321 payment URIs and QR codes for entries, and a ZIP-321 multi-payment (address.1, amount.1, memo.1) for prizes. The game never touches keys; the player's own wallet signs. Testnet (TAZ) only.
- **Использование ИИ (EN):** The idea, game rules and tournament design are mine. Most of the code (engine, renderer, app, tests), the demo video pipeline and the music were built during the weekend with major help from Claude (Anthropic). I reviewed, ran and tested it and can explain every part (see docs/how-it-works-ru.md).
- **Работа до хакатона (EN):** None. All Shielded Runner code was written during the weekend. The small ZIP-321 helper module (src/zcash.js) is shared with my other weekend project, ZecBonus. The QR library is qrcode-generator (MIT).

## Это знаете только вы

- Телефон и email для формы
- Ваш ник в Telegram, если форма его спросит

## Если жюри спросит про ограничения

Счёт можно подделать только ботом, который реально проходит трассу: повтор доказывает, что счёт возможен, но не что играл человек. Хеш блока берётся с Blockchair и проверяется на своей ноде. Организатор видит записи, потому что у него ключ просмотра. Подробнее в README, раздел «Limitations, honestly».
