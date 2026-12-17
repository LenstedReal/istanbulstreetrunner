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

from . import moderation, revenuecat, security, services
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
    # 3.0.0: until when (server time) the apps still show the tab after the cancellation.
    tab_visible_until: datetime | None = None
    clear_tab_visible_until: bool = False


class ContestCancelIn(BaseModel):
    """Permanent cancellation (3.0.0). `confirm` must be exactly CANCEL_PERMANENTLY."""

    confirm: str
    tab_visible_until: datetime | None = None
    notice_version: str = Field(default="3.0.0", min_length=1, max_length=20)


class ContestRunOut(BaseModel):
    """One of the winner's recent runs, for the owner's cheat review before the prize."""

    started_at: datetime | None = None
    score: int = 0
    distance: int = 0
    duration_ms: int = 0
    revives: int = 0
    district: str | None = None
    accepted: bool = True
    reasons: list[str] = Field(default_factory=list)
    client_version: str | None = None


class ContestWinnerOut(BaseModel):
    public_id: str
    nickname: str
    # The friend code is what scripts/admin_tools.py takes (--code), so the winner is found at once.
    friend_code: str = ""
    score: int
    claim_code: str
    decided_at: datetime | None = None
    # Review material: account age, run count, anti-cheat flags and the last runs.
    created_at: datetime | None = None
    runs: int = 0
    flags: int = 0
    recent_runs: list[ContestRunOut] = Field(default_factory=list)


class ContestConfigOut(BaseModel):
    goal: int
    enabled: bool
    count_override: int | None = None
    ends_at: datetime | None = None
    players: int
    phase: str
    status: str = "active"
    cancelled_at: datetime | None = None
    tab_visible_until: datetime | None = None
    tab_visible: bool = True
    notice_version: str | None = None
    # Decided on the first contest request after the end; compare `claim_code` with the e-mail.
    winner: ContestWinnerOut | None = None


async def _contest_out(db, request: Request) -> ContestConfigOut:
    cfg = await services.contest_config(db)
    players = await db.players.count_documents(services.ACTIVE)
    total = int(cfg["count_override"]) if cfg.get("count_override") is not None else players
    cancelled = services.contest_cancelled(cfg)
    phase = "cancelled" if cancelled else services.contest_phase(total, int(cfg["goal"]), cfg.get("ends_at"))
    rec = await services.decide_contest_winner(db, cfg) if phase == "ended" else None
    winner = None
    if rec:
        player = await services.find_player(db, rec.get("player_id", "")) if security.is_object_id(rec.get("player_id", "")) else None
        cursor = db.runs.find({"player_id": rec.get("player_id", ""), "status": "finished"}, {"started_at": 1, "score": 1, "distance": 1, "duration_ms": 1, "revives": 1, "district": 1, "result": 1, "client_version": 1}).sort([("started_at", -1)]).limit(30)
        recent = [
            ContestRunOut(
                started_at=services.aware(r.get("started_at")),
                score=int(r.get("score", 0)),
                distance=int(r.get("distance", 0)),
                duration_ms=int(r.get("duration_ms", 0)),
                revives=int(r.get("revives", 0)),
                district=r.get("district"),
                accepted=bool((r.get("result") or {}).get("accepted", True)),
                reasons=list((r.get("result") or {}).get("reasons", [])),
                client_version=r.get("client_version"),
            )
            for r in await cursor.to_list(30)
        ]
        winner = ContestWinnerOut(
            public_id=rec.get("public_id", ""),
            nickname=rec.get("nickname", ""),
            friend_code=str((player or {}).get("friend_code", "")),
            score=int(rec.get("score", 0)),
            claim_code=str(rec.get("claim_code", "")),
            decided_at=services.aware(rec.get("decided_at")),
            created_at=services.aware((player or {}).get("created_at")),
            runs=int((player or {}).get("runs", 0)),
            flags=int((player or {}).get("flags", 0)),
            recent_runs=recent,
        )
    return ContestConfigOut(
        goal=int(cfg["goal"]),
        enabled=bool(cfg["enabled"]),
        count_override=cfg.get("count_override"),
        ends_at=services.aware(cfg.get("ends_at")),
        players=players,
        phase=phase,
        status=str(cfg.get("status") or "active"),
        cancelled_at=services.aware(cfg.get("cancelled_at")),
        tab_visible_until=services.aware(cfg.get("tab_visible_until")),
        tab_visible=services.contest_tab_visible(cfg),
        notice_version=cfg.get("notice_version"),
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
    if body.clear_tab_visible_until:
        changes["tab_visible_until"] = None
    elif body.tab_visible_until is not None:
        changes["tab_visible_until"] = services.aware(body.tab_visible_until)
    await services.set_contest_config(db, changes)
    # The public endpoint caches the player count and the "still accepting runs" answer for a minute.
    request.app.state.contest_count = None
    request.app.state.contest_accepts = None
    await services.audit(db, "admin_contest", **{k: (v.isoformat() if isinstance(v, datetime) else v) for k, v in changes.items()})
    return await _contest_out(db, request)


@router.post("/contest/cancel", response_model=ContestConfigOut)
async def cancel_contest(body: ContestCancelIn, request: Request):
    """3.0.0: cancel the contest permanently. Idempotent, deletes no record."""
    _require_admin(request)
    if body.confirm != "CANCEL_PERMANENTLY":
        raise HTTPException(400, "confirm must be CANCEL_PERMANENTLY")
    db = get_db(request)
    until = services.aware(body.tab_visible_until) if body.tab_visible_until else None
    await services.cancel_contest(db, until, body.notice_version)
    request.app.state.contest_count = None
    request.app.state.contest_accepts = None
    await services.audit(db, "admin_contest_cancel", tab_visible_until=until.isoformat() if until else None, notice_version=body.notice_version)
    return await _contest_out(db, request)


# ----------------------------------------------------------------- welcome pack marks (3.0.0)
@router.post("/grant-marks/backfill")
async def backfill_grant_marks(request: Request):
    """Give every account that already received the welcome pack (before 3.0.0) the anonymous
    per-purchase mark, so deleting such an account does not reopen the pack. Idempotent;
    reads RevenueCat once per account; deletes nothing."""
    _require_admin(request)
    settings = request.app.state.settings
    if not settings.revenuecat_secret:
        raise HTTPException(409, "REVENUECAT_SECRET_KEY is not set")
    if not settings.grant_pepper:
        raise HTTPException(409, "GRANT_PEPPER is not set")
    db = get_db(request)
    rows = await db.ledger.find({"kind": "welcome", "key": "subscription"}, {"player_id": 1}).to_list(100_000)
    marked = already = no_order = failed = 0
    for row in rows:
        try:
            _, order = await revenuecat.premium_with_order(settings.revenuecat_secret, str(row.get("player_id", "")))
        except revenuecat.RevenueCatUnavailable:
            failed += 1
            continue
        if not order:
            no_order += 1
            continue
        if await services.claim_grant_mark(db, services.grant_mark(settings.grant_pepper, "welcome", order), "welcome"):
            marked += 1
        else:
            already += 1
    await services.audit(db, "admin_grant_marks_backfill", accounts=len(rows), marked=marked, already=already, no_order=no_order, failed=failed)
    return {"accounts": len(rows), "marked": marked, "already": already, "no_order": no_order, "failed": failed}
