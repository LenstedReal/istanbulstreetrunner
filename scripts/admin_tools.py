"""Small admin tasks for moderation and deletion requests that arrive by e-mail.

    python3 scripts/admin_tools.py stats
    python3 scripts/admin_tools.py reports                      # open nickname/cheating reports
    python3 scripts/admin_tools.py rename  --code K7F2PX --nickname "Koşucu 123"
    python3 scripts/admin_tools.py unhide  --code K7F2PX
    python3 scripts/admin_tools.py resolve --report <report id>
    python3 scripts/admin_tools.py delete  --code K7F2PX --yes  # same cascade as in-app deletion

3.0.0, through the server's admin API (needs ISR_API_URL and ADMIN_SECRET; caches are reset there):
    python3 scripts/admin_tools.py contest-status
    python3 scripts/admin_tools.py contest-cancel --until 2026-12-21T23:59:00+03:00 --yes
    python3 scripts/admin_tools.py grant-backfill               # marks for packs given before 3.0.0

Players are found by their friend code, which they can read in the app.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone

try:  # only the database commands need pymongo; the 3.0.0 API commands run without it (Termux)
    from bson import ObjectId
    from pymongo import MongoClient
except ImportError:  # pragma: no cover
    ObjectId = MongoClient = None  # type: ignore[assignment]


def db_handle():
    if MongoClient is None:
        print("Bu komut için pymongo gerekli: pip install pymongo", file=sys.stderr)
        raise SystemExit(2)
    url = os.environ.get("MONGO_URL")
    if not url:
        print("MONGO_URL ortam değişkeni gerekli.", file=sys.stderr)
        raise SystemExit(2)
    return MongoClient(url, serverSelectionTimeoutMS=15000)[os.environ.get("DB_NAME", "istanbulstreetrunner")]


def find(db, code: str):
    doc = db.players.find_one({"friend_code": code.strip().upper(), "deleted_at": None})
    if not doc:
        print("Bu arkadaş koduyla oyuncu bulunamadı.", file=sys.stderr)
        raise SystemExit(3)
    return doc


def delete_cascade(db, doc) -> None:
    pid = str(doc["_id"])
    db.friendships.delete_many({"$or": [{"player_id": pid}, {"friend_id": pid}]})
    for coll in ("credentials", "runs", "presence", "transfer_codes", "recovery_codes", "saves", "missions", "ledger"):
        db[coll].delete_many({"player_id": pid})
    db.blocks.delete_many({"$or": [{"player_id": pid}, {"blocked_id": pid}]})
    db.reports.delete_many({"$or": [{"target_id": pid}, {"reporter_id": pid}]})
    db.players.delete_one({"_id": doc["_id"]})


def api(method: str, path: str, body: dict | None = None) -> dict:
    """Call /api/v2/admin on the live server. The secret is read from the environment only."""
    base = (os.environ.get("ISR_API_URL") or "https://istanbulstreetrunner-api.onrender.com").rstrip("/")
    secret = os.environ.get("ADMIN_SECRET")
    if not secret:
        print("ADMIN_SECRET ortam değişkeni gerekli.", file=sys.stderr)
        raise SystemExit(2)
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(base + "/api/v2/admin" + path, data=data, method=method, headers={"X-Admin-Secret": secret, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=300) as resp:  # noqa: S310 - fixed https base
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        print(f"Sunucu hatası {e.code}: {e.read().decode('utf-8', 'replace')[:300]}", file=sys.stderr)
        raise SystemExit(4) from None


def print_contest(c: dict) -> None:
    for k in ("status", "phase", "enabled", "tab_visible", "tab_visible_until", "cancelled_at", "notice_version", "goal", "players"):
        print(f"{k}: {c.get(k)}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("command", choices=["stats", "reports", "rename", "unhide", "resolve", "delete", "contest-status", "contest-cancel", "grant-backfill"])
    ap.add_argument("--until", help="contest-cancel: sekmenin görüneceği son an (ISO 8601, saat dilimiyle)")
    ap.add_argument("--code")
    ap.add_argument("--nickname")
    ap.add_argument("--report")
    ap.add_argument("--yes", action="store_true")
    a = ap.parse_args()
    if a.command == "contest-status":
        print_contest(api("GET", "/contest"))
        return 0
    if a.command == "contest-cancel":
        until = None
        if a.until:
            try:
                parsed = datetime.fromisoformat(a.until)
            except ValueError:
                print("--until ISO 8601 olmalı, ör. 2026-12-21T23:59:00+03:00", file=sys.stderr)
                return 2
            if parsed.tzinfo is None:
                print("--until saat dilimi içermeli (+03:00 gibi).", file=sys.stderr)
                return 2
            until = parsed.isoformat()
        if not a.yes:
            print("Yarışma KALICI olarak iptal edilecek (kayıt silinmez). Onaylamak için --yes ekle.")
            return 1
        print_contest(api("POST", "/contest/cancel", {"confirm": "CANCEL_PERMANENTLY", "tab_visible_until": until, "notice_version": "3.0.0"}))
        return 0
    if a.command == "grant-backfill":
        print(api("POST", "/grant-marks/backfill", {}))
        return 0
    db = db_handle()

    if a.command == "stats":
        print("oyuncu:", db.players.count_documents({"deleted_at": None}))
        print("gizlenen:", db.players.count_documents({"hidden": True}))
        print("açık şikâyet:", db.reports.count_documents({"status": "open"}))
    elif a.command == "reports":
        for r in db.reports.find({"status": "open"}).sort("created_at", -1).limit(100):
            target = db.players.find_one({"_id": ObjectId(r["target_id"])}) if ObjectId.is_valid(r["target_id"]) else None
            code = target["friend_code"] if target else "-"
            print(f"{r['_id']}  {r['reason']:<9} {r.get('target_nickname', '')!r:<20} kod={code}  {r.get('note', '')}")
    elif a.command == "rename":
        doc = find(db, a.code or "")
        if not a.nickname:
            print("--nickname gerekli", file=sys.stderr)
            return 2
        db.players.update_one({"_id": doc["_id"]}, {"$set": {"nickname": a.nickname, "updated_at": datetime.now(timezone.utc)}})
        print("Takma ad değişti.")
    elif a.command == "unhide":
        doc = find(db, a.code or "")
        db.players.update_one({"_id": doc["_id"]}, {"$set": {"hidden": False, "flags": 0}})
        print("Oyuncu sıralamaya geri döndü.")
    elif a.command == "resolve":
        db.reports.update_one({"_id": ObjectId(a.report)}, {"$set": {"status": "closed"}})
        print("Şikâyet kapatıldı.")
    elif a.command == "delete":
        doc = find(db, a.code or "")
        if not a.yes:
            print(f"{doc['nickname']!r} silinecek. Onaylamak için --yes ekle.")
            return 1
        delete_cascade(db, doc)
        print("Hesap ve bağlı tüm veriler silindi.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
