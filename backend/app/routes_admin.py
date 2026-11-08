"""Owner-only maintenance routes. Enabled only when ADMIN_SECRET is set; every call
needs the header `X-Admin-Secret`. Nothing here is reachable from the game client.

Deleting is always preceded by a copy into the `archive` collection, so a reset can
be undone with /restore-world."""
from __future__ import annotations

import hmac
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from . import moderation, security, services
from .deps import client_ip, get_db, limit

router = APIRouter(prefix="/api/v2/admin")

PLAYER_LINKED = ("friendships", "credentials", "runs", "blocks", "presence", "transfer_codes", "recovery_codes", "saves", "missions", "ledger", "reports")


def _require_admin(request: Request) -> None:
    secret = request.app.state.settings.admin_secret
    if not secret:
        raise HTTPException(404, "Not found")
    limit(request, "admin", client_ip(request))
    given = request.headers.get("x-admin-secret") or ""
    if not hmac.compare_digest(given.encode(), secret.encode()):
        raise HTTPException(401, "Admin secret wrong")


class PlayerRow(BaseModel):
    id: str
    nickname: str
    friend_code: str
    high_score: int
    runs: int
    created_at: datetime | None = None


class PlayersOut(BaseModel):
    total: int
    players: list[PlayerRow]


class ResetIn(BaseModel):
    """Friend codes of the accounts to keep; everyone else is archived and deleted."""

    keep: list[str] = Field(default_factory=list, max_length=200)
    dry_run: bool = True


class ResetOut(BaseModel):
    dry_run: bool
    kept: list[str]
    deleted: int
    archive_id: str | None = None
    freed_nicknames: list[str]


class RestoreIn(BaseModel):
    archive_id: str


def _row(doc: dict) -> PlayerRow:
    return PlayerRow(
        id=str(doc["_id"]),
        nickname=doc.get("nickname", ""),
        friend_code=doc.get("friend_code", ""),
        high_score=int(doc.get("high_score", 0)),
        runs=int(doc.get("runs", 0)),
        created_at=doc.get("created_at"),
    )


@router.get("/players", response_model=PlayersOut)
async def list_players(request: Request, limit_n: int = 200):
    _require_admin(request)
    db = get_db(request)
    cursor = db.players.find({}, {"nickname": 1, "friend_code": 1, "high_score": 1, "runs": 1, "created_at": 1}).sort([("high_score", -1)]).limit(max(1, min(limit_n, 1000)))
    rows = [_row(d) for d in await cursor.to_list(None)]
    return PlayersOut(total=await db.players.count_documents({}), players=rows)


async def _archive_and_delete(db, victims: list[dict], kind: str, request: Request) -> str:
    """Copy the players and everything linked to them into `archive`, then delete them."""
    ids = [str(d["_id"]) for d in victims]
    archive: dict[str, Any] = {"kind": kind, "at": datetime.now(timezone.utc), "players": victims, "linked": {}}
    for coll in PLAYER_LINKED:
        query = {"$or": [{"player_id": {"$in": ids}}, {"friend_id": {"$in": ids}}, {"blocked_id": {"$in": ids}}, {"target_id": {"$in": ids}}, {"reporter_id": {"$in": ids}}]}
        archive["linked"][coll] = await db[coll].find(query).to_list(None)
    res = await db.archive.insert_one(archive)
    for coll, docs in archive["linked"].items():
        if docs:
            await db[coll].delete_many({"_id": {"$in": [d["_id"] for d in docs]}})
    await db.players.delete_many({"_id": {"$in": [d["_id"] for d in victims]}})
    await services.audit(db, "admin_" + kind, deleted=len(victims), archive=str(res.inserted_id), ip=security.anonymize(client_ip(request)))
    return str(res.inserted_id)


@router.post("/reset-world", response_model=ResetOut)
async def reset_world(body: ResetIn, request: Request):
    """Archive and delete EVERY player except the given friend codes. Pre-release clean-up only."""
    _require_admin(request)
    db = get_db(request)
    keep = {c.strip().upper() for c in body.keep if c.strip()}
    victims = [d for d in await db.players.find({}).to_list(None) if (d.get("friend_code") or "").upper() not in keep]
    out = ResetOut(dry_run=body.dry_run, kept=sorted(keep), deleted=len(victims), freed_nicknames=sorted({d.get("nickname", "") for d in victims if d.get("nickname")}))
    if body.dry_run or not victims:
        return out
    out.archive_id = await _archive_and_delete(db, victims, "reset-world", request)
    return out


class DeleteIn(BaseModel):
    """Only the named accounts are archived and deleted: by nickname (every account whose
    name folds to it: case, Turkish letters, spacing) and/or by friend code. Everyone else is untouched."""

    nicknames: list[str] = Field(default_factory=list, max_length=200)
    friend_codes: list[str] = Field(default_factory=list, max_length=200)
    dry_run: bool = True


class DeleteOut(BaseModel):
    dry_run: bool
    deleted: int
    players: list[PlayerRow]
    archive_id: str | None = None


@router.post("/delete-players", response_model=DeleteOut)
async def delete_players(body: DeleteIn, request: Request):
    _require_admin(request)
    db = get_db(request)
    names = {moderation.nickname_key(n) for n in body.nicknames if n.strip()} - {""}
    codes = {c.strip().upper() for c in body.friend_codes if c.strip()}
    victims = [
        d
        for d in await db.players.find({}).to_list(None)
        if moderation.nickname_key(d.get("nickname") or "") in names or (d.get("friend_code") or "").upper() in codes
    ]
    out = DeleteOut(dry_run=body.dry_run, deleted=len(victims), players=[_row(d) for d in victims])
    if body.dry_run or not victims:
        return out
    out.archive_id = await _archive_and_delete(db, victims, "delete-players", request)
    return out


class TransferIn(BaseModel):
    """The account to hand over: its friend code, or its nickname (folded like everywhere
    else: case, Turkish letters, spacing). The friend code wins when both are given."""

    friend_code: str = Field(default="", max_length=32)
    nickname: str = Field(default="", max_length=64)


class TransferOut(BaseModel):
    code: str
    expires_at: datetime
    player: PlayerRow


@router.post("/transfer-code", response_model=TransferOut)
async def admin_transfer_code(body: TransferIn, request: Request):
    """A one-time transfer code (24 h) for a player whose game was uninstalled or whose phone
    is gone, so the old device cannot make one. Entered in Settings → Account → "Kodu gir",
    it moves the whole account (nickname, scores, friends, cloud save) to the new install,
    exactly like a code made on the old phone. Nothing is deleted or changed here."""
    _require_admin(request)
    db = get_db(request)
    code = security.normalize_code(body.friend_code)
    key = moderation.nickname_key(body.nickname) if body.nickname.strip() else ""
    if not code and not key:
        raise HTTPException(422, "friend_code ya da nickname gerekli")
    if code:
        matches = await db.players.find({"friend_code": code, **services.ACTIVE}).to_list(None)
    else:
        active = await db.players.find(dict(services.ACTIVE)).to_list(None)
        matches = [d for d in active if moderation.nickname_key(d.get("nickname") or "") == key]
    if not matches:
        raise HTTPException(404, "Oyuncu bulunamadı")
    if len(matches) > 1:
        listed = ", ".join(f"{d.get('nickname', '')} ({d.get('friend_code', '')})" for d in matches[:10])
        raise HTTPException(409, f"Birden fazla hesap uyuyor: {listed}. friend_code ile tekrar dene.")
    doc = matches[0]
    transfer, expires = await services.create_transfer_code(db, str(doc["_id"]))
    await services.audit(db, "admin_transfer_code", player=security.anonymize(str(doc["_id"])), ip=security.anonymize(client_ip(request)))
    return TransferOut(code=transfer, expires_at=expires, player=_row(doc))


@router.post("/restore-world")
async def restore_world(body: RestoreIn, request: Request):
    """Put an archived reset back (players and everything linked to them)."""
    _require_admin(request)
    db = get_db(request)
    from bson import ObjectId

    try:
        oid = ObjectId(body.archive_id)
    except Exception:  # noqa: BLE001 - any malformed id is "not found"
        raise HTTPException(404, "Archive not found") from None
    archive = await db.archive.find_one({"_id": oid})
    if not archive:
        raise HTTPException(404, "Archive not found")
    restored = 0
    for doc in archive.get("players", []):
        if await db.players.find_one({"_id": doc["_id"]}, {"_id": 1}) is None:
            await db.players.insert_one(doc)
            restored += 1
    for coll, docs in archive.get("linked", {}).items():
        for doc in docs:
            if await db[coll].find_one({"_id": doc["_id"]}, {"_id": 1}) is None:
                await db[coll].insert_one(doc)
    await services.audit(db, "admin_restore", restored=restored, archive=body.archive_id)
    return {"ok": True, "restored_players": restored}


# ----------------------------------------------------------------- contest (2.0.6)
class ContestIn(BaseModel):
    """Launch contest controls. Only the fields given change; `clear_*` removes a value.
    `count_override` is the official Google Play install count (shown instead of the
    server's player count); `ends_at` is the end date announced once the goal is reached."""

    goal: int | None = Field(default=None, ge=1, le=100_000_000)
    count_override: int | None = Field(default=None, ge=0, le=1_000_000_000)
    clear_count_override: bool = False
    ends_at: datetime | None = None
    clear_ends_at: bool = False
    enabled: bool | None = None
    # Forget a decided winner (only before the prize is handed over, e.g. after a disqualification).
    clear_winner: bool = False


class ContestWinnerOut(BaseModel):
    public_id: str
    nickname: str
    score: int
    claim_code: str
    decided_at: datetime | None = None


class ContestConfigOut(BaseModel):
    goal: int
    enabled: bool
    count_override: int | None = None
    ends_at: datetime | None = None
    players: int
    phase: str
    # Decided on the first contest request after the end; compare `claim_code` with the e-mail.
    winner: ContestWinnerOut | None = None


async def _contest_out(db, request: Request) -> ContestConfigOut:
    cfg = await services.contest_config(db)
    players = await db.players.count_documents(services.ACTIVE)
    total = int(cfg["count_override"]) if cfg.get("count_override") is not None else players
    phase = services.contest_phase(total, int(cfg["goal"]), cfg.get("ends_at"))
    rec = await services.decide_contest_winner(db, cfg) if phase == "ended" else None
    winner = (
        ContestWinnerOut(public_id=rec.get("public_id", ""), nickname=rec.get("nickname", ""), score=int(rec.get("score", 0)), claim_code=str(rec.get("claim_code", "")), decided_at=services.aware(rec.get("decided_at")))
        if rec
        else None
    )
    return ContestConfigOut(
        goal=int(cfg["goal"]),
        enabled=bool(cfg["enabled"]),
        count_override=cfg.get("count_override"),
        ends_at=services.aware(cfg.get("ends_at")),
        players=players,
        phase=phase,
        winner=winner,
    )


@router.get("/contest", response_model=ContestConfigOut)
async def get_contest(request: Request):
    _require_admin(request)
    return await _contest_out(get_db(request), request)


@router.post("/contest", response_model=ContestConfigOut)
async def set_contest(body: ContestIn, request: Request):
    _require_admin(request)
    db = get_db(request)
    changes: dict[str, Any] = {}
    if body.goal is not None:
        changes["goal"] = body.goal
    if body.clear_count_override:
        changes["count_override"] = None
    elif body.count_override is not None:
        changes["count_override"] = body.count_override
    if body.clear_ends_at:
        changes["ends_at"] = None
    elif body.ends_at is not None:
        changes["ends_at"] = services.aware(body.ends_at)
    if body.enabled is not None:
        changes["enabled"] = body.enabled
    if body.clear_winner or body.clear_ends_at:
        changes["winner"] = None
    await services.set_contest_config(db, changes)
    # The public endpoint caches the player count and the "still accepting runs" answer for a minute.
    request.app.state.contest_count = None
    request.app.state.contest_accepts = None
    await services.audit(db, "admin_contest", **{k: (v.isoformat() if isinstance(v, datetime) else v) for k, v in changes.items()})
    return await _contest_out(db, request)
