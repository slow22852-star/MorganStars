# MorgenStars — запуск backend на Wispbyte

## Переменные окружения (Wispbyte → Variables / Secrets)

Добавь:
- `BOT_TOKEN` — НОВЫЙ токен из BotFather после отзыва старого.
- `WEBAPP_URL` — `https://slow22852-star.github.io/MorganStars/`
- `PORT` — порт, который выдаёт Wispbyte (если платформа задаёт его автоматически, оставь её значение).
- `DB_PATH` — `morgenstars.sqlite3`

Не добавляй токен в GitHub и не отправляй его в чат.

## Команда запуска

```bash
pip install -r requirements.txt
python bot.py
```

Если Wispbyte просит Startup Command, укажи `python bot.py`.

## Подключение frontend после запуска Wispbyte

1. Скопируй публичный HTTPS-домен сервера Wispbyte.
2. Открой `config.js` и замени пустое значение `window.MORGENSTARS_API_BASE = "";` на домен, например `https://your-server.wispbyte.app` (без завершающего слеша).
3. Сохрани файл. Открой Mini App из Telegram, а не обычной вкладкой браузера.
4. После подключения метка «ДЕМО» сменится на «СЕРВЕР», а баланс будет загружаться из SQLite.

## Проверка

Открой в браузере адрес сервера с путём `/health`. Должен вернуться JSON:
`{"ok":true,"service":"MorgenStars API"}`

## Важно

- Backend проверяет подпись Telegram Mini App `initData`; нельзя доверять Telegram ID или балансу, присланному фронтендом.
- SQLite хранит единый баланс по Telegram ID. Для постоянной работы включи persistent storage на Wispbyte или позже перенеси базу на PostgreSQL.
- Ежедневная активность начисляет фиксированные +1 MS, подарок под ёлкой — фиксированные +5 MS, каждый раз не чаще одного раза за 24 часа.
- Задания с подпиской и переходами пока не начисляют баллы: сначала нужно добавить серверную проверку факта выполнения. Не включай демо-начисления как реальные.
- Frontend GitHub Pages пока не подключён к API: для завершения связи нужен публичный HTTPS-домен Wispbyte. После запуска добавим его в конфигурацию Mini App и включим Telegram WebApp SDK.
