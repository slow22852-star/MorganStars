import asyncio
import hashlib
import hmac
import json
import os
import sqlite3
import time
from contextlib import closing
from urllib.parse import parse_qsl

from aiogram import Bot, Dispatcher
from aiogram.filters import CommandStart
from aiogram.types import (
    KeyboardButton,
    MenuButtonWebApp,
    ReplyKeyboardMarkup,
    WebAppInfo,
    InlineKeyboardMarkup,
    InlineKeyboardButton,
)
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware

BOT_TOKEN = os.getenv("BOT_TOKEN", "").strip()
WEBAPP_URL = os.getenv(
    "WEBAPP_URL", "https://slow22852-star.github.io/MorganStars/"
).strip()
PORT = int(os.getenv("PORT", "8000"))
DB_PATH = os.getenv("DB_PATH", "morgenstars.sqlite3")
AUTH_MAX_AGE = 24 * 60 * 60
DAY = 24 * 60 * 60

if not BOT_TOKEN:
    raise RuntimeError("BOT_TOKEN is missing. Add it to Wispbyte environment variables.")

bot = Bot(BOT_TOKEN)
dp = Dispatcher()
app = FastAPI(title="MorgenStars API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://slow22852-star.github.io",
        "https://web.telegram.org",
        "https://t.me",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


def db():
    conn = sqlite3.connect(DB_PATH, timeout=20)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with closing(db()) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS users (
                telegram_id INTEGER PRIMARY KEY,
                username TEXT NOT NULL DEFAULT '',
                first_name TEXT NOT NULL DEFAULT '',
                balance INTEGER NOT NULL DEFAULT 0,
                roulette_at INTEGER NOT NULL DEFAULT 0,
                tree_at INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL
            )
        """)
        conn.commit()


def verify_init_data(init_data: str) -> dict:
    if not init_data:
        raise HTTPException(status_code=401, detail="Telegram initData is missing")

    fields = dict(parse_qsl(init_data, keep_blank_values=True))
    received_hash = fields.pop("hash", None)
    if not received_hash:
        raise HTTPException(status_code=401, detail="Telegram initData hash is missing")

    data_check_string = "\n".join(
        f"{key}={value}" for key, value in sorted(fields.items())
    )
    secret_key = hmac.new(
        BOT_TOKEN.encode("utf-8"), b"WebAppData", hashlib.sha256
    ).digest()
    calculated_hash = hmac.new(
        secret_key, data_check_string.encode("utf-8"), hashlib.sha256
    ).hexdigest()

    if not hmac.compare_digest(calculated_hash, received_hash):
        raise HTTPException(status_code=401, detail="Telegram initData signature is invalid")

    try:
        auth_date = int(fields.get("auth_date", "0"))
        user = json.loads(fields.get("user", "{}"))
        telegram_id = int(user["id"])
    except (ValueError, TypeError, KeyError, json.JSONDecodeError):
        raise HTTPException(status_code=401, detail="Telegram user data is invalid")

    now = int(time.time())
    if auth_date <= 0 or now - auth_date > AUTH_MAX_AGE or auth_date > now + 60:
        raise HTTPException(status_code=401, detail="Telegram session expired")

    return {
        "id": telegram_id,
        "username": str(user.get("username") or ""),
        "first_name": str(user.get("first_name") or "Пользователь"),
    }


def current_user(authorization: str | None):
    if not authorization or not authorization.startswith("tma "):
        raise HTTPException(status_code=401, detail="Open MorgenStars from Telegram")
    return verify_init_data(authorization[4:].strip())


def ensure_user(user: dict):
    with closing(db()) as conn:
        conn.execute(
            """INSERT INTO users(telegram_id, username, first_name, created_at)
               VALUES (?, ?, ?, ?)
               ON CONFLICT(telegram_id) DO UPDATE SET
                 username=excluded.username, first_name=excluded.first_name""",
            (user["id"], user["username"], user["first_name"], int(time.time())),
        )
        conn.commit()


@dp.message(CommandStart())
async def start_command(message):
    keyboard = ReplyKeyboardMarkup(
        keyboard=[[
            KeyboardButton(
                text="Открыть MorgenStars",
                web_app=WebAppInfo(url=WEBAPP_URL),
            )
        ]],
        resize_keyboard=True,
        is_persistent=True,
    )
    await message.answer(
        "Добро пожаловать в MorgenStars! Открой Mini App кнопкой ниже.",
        reply_markup=keyboard,
    )
    try:
        await bot.set_chat_menu_button(
            chat_id=message.chat.id,
            menu_button=MenuButtonWebApp(
                text="MorgenStars",
                web_app=WebAppInfo(url=WEBAPP_URL),
            ),
        )
    except Exception:
        pass


@app.on_event("startup")
async def on_startup():
    init_db()
    app.state.bot_polling = asyncio.create_task(dp.start_polling(bot))


@app.on_event("shutdown")
async def on_shutdown():
    task = getattr(app.state, "bot_polling", None)
    if task:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass
    await bot.session.close()


@app.get("/health")
async def health():
    return {"ok": True, "service": "MorgenStars API"}


@app.get("/api/me")
async def me(authorization: str | None = Header(default=None)):
    user = current_user(authorization)
    ensure_user(user)
    with closing(db()) as conn:
        row = conn.execute(
            "SELECT balance, roulette_at, tree_at FROM users WHERE telegram_id=?",
            (user["id"],),
        ).fetchone()
    return {
        "ok": True,
        "user": {
            "id": user["id"],
            "name": user["first_name"],
            "username": user["username"],
        },
        "balance": row["balance"],
        "roulette_at": row["roulette_at"],
        "tree_at": row["tree_at"],
        "server_time": int(time.time()),
    }


def claim_daily(user: dict, column: str, reward: int, label: str):
    now = int(time.time())
    ensure_user(user)
    with closing(db()) as conn:
        try:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                f"SELECT balance, {column} AS claimed_at FROM users WHERE telegram_id=?",
                (user["id"],),
            ).fetchone()
            if now - int(row["claimed_at"]) < DAY:
                remaining = DAY - (now - int(row["claimed_at"]))
                conn.rollback()
                raise HTTPException(
                    status_code=409,
                    detail={"message": "Бонус уже получен", "remaining": remaining},
                )
            conn.execute(
                f"UPDATE users SET balance=balance+?, {column}=? WHERE telegram_id=?",
                (reward, now, user["id"]),
            )
            balance = int(row["balance"]) + reward
            conn.commit()
        except HTTPException:
            raise
        except Exception:
            conn.rollback()
            raise
    return {"ok": True, "reward": reward, "balance": balance, "label": label}


@app.post("/api/claim/roulette")
async def claim_roulette(authorization: str | None = Header(default=None)):
    user = current_user(authorization)
    # This is a fixed daily activity reward, not a chance-based prize wheel.
    return claim_daily(user, "roulette_at", 1, "daily_activity")


@app.post("/api/claim/tree")
async def claim_tree(authorization: str | None = Header(default=None)):
    user = current_user(authorization)
    return claim_daily(user, "tree_at", 5, "tree_gift")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=PORT)
