#!/usr/bin/env python3
import glob
import os
import subprocess
import sys
import time

import requests

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

ADMIN_API = os.environ.get("ADMIN_API", "").rstrip("/")
ADMIN_SECRET = os.environ.get("ADMIN_SECRET", "")
BOT_TOKEN = os.environ.get("BOT_TOKEN", "")
STORAGE_CHAT_ID = os.environ.get("STORAGE_CHAT_ID", "")
DOWNLOAD_DIR = os.environ.get("DOWNLOAD_DIR", "./refill/downloads")
TG_API = "https://api.telegram.org"


def fetch_wanted():
    r = requests.get(f"{ADMIN_API}/api/wanted", headers={"Authorization": f"Bearer {ADMIN_SECRET}"}, timeout=30)
    r.raise_for_status()
    return r.json().get("tracks", [])


def download_track(spotify_id):
    os.makedirs(DOWNLOAD_DIR, exist_ok=True)
    url = f"https://open.spotify.com/track/{spotify_id}"
    before = set(glob.glob(os.path.join(DOWNLOAD_DIR, "*.mp3")))
    env = os.environ.copy()
    env["PATH"] = os.path.dirname(sys.executable) + os.pathsep + env.get("PATH", "")
    subprocess.run(["spotdl", "download", url, "--output", DOWNLOAD_DIR], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    after = set(glob.glob(os.path.join(DOWNLOAD_DIR, "*.mp3")))
    new = sorted(after - before, key=os.path.getmtime, reverse=True)
    return new[0] if new else None


def upload_track(path, track):
    with open(path, "rb") as f:
        data = {"chat_id": STORAGE_CHAT_ID, "title": track.get("title") or "Unknown", "performer": track.get("artist") or "Unknown"}
        if track.get("duration_ms"):
            data["duration"] = max(1, int(track["duration_ms"] // 1000))
        if track.get("album_art_url"):
            data["thumb"] = track["album_art_url"]
        r = requests.post(f"{TG_API}/bot{BOT_TOKEN}/sendAudio", data=data, files={"audio": (os.path.basename(path), f, "audio/mpeg")}, timeout=120)
        r.raise_for_status()
        result = r.json()["result"]
        return {"file_id": result["audio"]["file_id"], "message_id": result["message_id"], "chat_id": result["chat"]["id"]}


def register(track, upload):
    body = {
        "spotify_id": track["spotify_id"],
        "title": track.get("title"),
        "artist": track.get("artist"),
        "album": track.get("album"),
        "album_art_url": track.get("album_art_url"),
        "duration_ms": track.get("duration_ms"),
        "bot_file_id": upload["file_id"],
        "storage_chat_id": str(upload["chat_id"]),
        "storage_message_id": upload["message_id"],
    }
    r = requests.post(f"{ADMIN_API}/api/ingest", json=body, headers={"Authorization": f"Bearer {ADMIN_SECRET}"}, timeout=30)
    r.raise_for_status()


def main():
    if not all([ADMIN_API, ADMIN_SECRET, BOT_TOKEN, STORAGE_CHAT_ID]):
        print("Set ADMIN_API, ADMIN_SECRET, BOT_TOKEN, STORAGE_CHAT_ID.")
        sys.exit(1)

    limit = int(sys.argv[1]) if len(sys.argv) > 1 else 1000
    tracks = fetch_wanted()
    if not tracks:
        print("Nothing to download.")
        return

    print(f"Downloading up to {limit} of {len(tracks)} tracks...")
    ok = failed = 0

    for track in tracks[:limit]:
        name = f"{track.get('title')} — {track.get('artist')}"
        print(f"\n▶ {name}")
        try:
            path = download_track(track["spotify_id"])
            if not path:
                print("   no file produced (skipping)")
                failed += 1
                continue
            upload = upload_track(path, track)
            register(track, upload)
            print(f"   uploaded & registered (msg {upload['message_id']})")
            ok += 1
        except Exception as e:
            print(f"   error: {e}")
            failed += 1
        time.sleep(0.5)

    print(f"\nDone. {ok} ok, {failed} failed.")


if __name__ == "__main__":
    main()
