# Telegram Rich Presence

Your personal Spotify library on Telegram, playable through a bot, with your currently-playing track pinned to your profile Music tab. Runs free on Cloudflare; audio files live in Telegram.

## Setup

### 1. Accounts & credentials (one time)

- **Bot**: [@BotFather](https://t.me/botfather) → `/newbot` → copy token → `/setinline` (enable inline search).
- **Storage channel**: create a private channel, add the **bot as admin** and **your account as member**, note its id (looks like `-1001234567890`; use @RawDataBot).
- **Spotify**: [Dashboard](https://developer.spotify.com/dashboard) → create app → redirect URI `https://<your-worker>.workers.dev/spotify/callback` (add after deploy) → copy Client ID + Client Secret.
- **Telegram API**: [my.telegram.org](https://my.telegram.org) → API development tools → copy api_id + api_hash.

### 2. Fill `.dev.vars`

Copy `.dev.vars.example` to `.dev.vars` and fill every field (bot token, bot username, Spotify id/secret, api_id/hash, a made-up `ADMIN_SECRET`, storage channel id).

### 3. Deploy (one command)

```bash
npm install
node scripts/setup.mjs
```

This creates the D1 database + KV namespace, applies the schema, sets secrets, deploys, and sets the webhook.

### 4. Connect Spotify

Open the URL printed at the end of setup (`https://<your-worker>/spotify/login`) and authorize.

### 5. Profile sync (userbot session)

```bash
node scripts/login.mjs
```

Scan the QR with your phone (Telegram → Settings → Devices → Link Device). The session is uploaded to KV automatically.

### 6. Bot commands

In BotFather: `/setcommands`:

```
start - Start / overview
now - What you're playing now
library - Browse your library
playlists - Your playlists
import - Pull your Spotify saved tracks
wanted - Songs waiting to be downloaded
```

### 7. Download tracks (Mac, on demand)

```bash
cd refill
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # fill ADMIN_API, ADMIN_SECRET, BOT_TOKEN, STORAGE_CHAT_ID
python refill.py
```

## Use

- Search + play: type `@yourbot <query>` in any chat.
- `/import` pulls your Spotify saved tracks, then run `refill.py` to download them.
- The bot pings you when enough un-downloaded songs pile up.

## Notes

- Requires Telegram Premium (profile Music tab).
- "Now playing" updates ~once/minute.
- Keep `ADMIN_SECRET` and the mtcute session string private.
