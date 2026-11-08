from datetime import datetime, timedelta, timezone

from .conftest import auth


def v2_player(client, nick="Yeni Koşucu"):
    r = client.post("/api/v2/players", json={"nickname": nick})
    assert r.status_code == 200, r.text
    body = r.json()
    return body["token"], body["player"]


def legacy_player(client, nick):
    r = client.post("/api/players", json={"nickname": nick})
    assert r.status_code == 200, r.text
    return r.json()


def backdate_run(raw_db, run_id, seconds):
    raw_db.runs.update_one({"run_id": run_id}, {"$set": {"started_at": datetime.now(timezone.utc) - timedelta(seconds=seconds)}})


def play(client, raw_db, token, *, score, coins, distance, seconds, revives=0, stats=None):
    run = client.post("/api/v2/runs", json={"client_version": "2.0.0"}, headers=auth(token)).json()
    backdate_run(raw_db, run["run_id"], seconds + 2)
    body = {"score": score, "coins": coins, "distance": distance, "duration_ms": seconds * 1000, "revives": revives, "stats": stats or {}}
    r = client.post(f"/api/v2/runs/{run['run_id']}/finish", json=body, headers=auth(token))
    assert r.status_code == 200, r.text
    return run, body, r.json()


def test_meta(client):
    m = client.get("/api/v2/meta").json()
    assert m["api"] == 2 and m["features"]["missions"] is True


def test_create_and_me(client):
    token, player = v2_player(client)
    assert len(player["public_id"]) == 16 and len(player["friend_code"]) == 6
    me = client.get("/api/v2/me", headers=auth(token))
    assert me.status_code == 200 and me.json()["id"] == player["id"]
    assert client.get("/api/v2/me").status_code == 401
    assert client.get("/api/v2/me", headers=auth("yanlis-token")).status_code == 401


def test_nickname_rules(client):
    assert client.post("/api/v2/players", json={"nickname": "Moderatör"}).status_code == 422
    token, _ = v2_player(client)
    r = client.patch("/api/v2/me", json={"nickname": "  Yeni   Ad "}, headers=auth(token))
    assert r.status_code == 200 and r.json()["nickname"] == "Yeni Ad"


def test_nickname_is_unique(client):
    token, _ = v2_player(client, "Boğaz Kaplanı")
    # Same name, different case/spelling family: refused for a new player and for a rename.
    assert client.post("/api/v2/players", json={"nickname": "BOĞAZ KAPLANI"}).status_code == 409
    assert client.post("/api/v2/players", json={"nickname": "bogaz kaplani"}).status_code == 409
    other, _ = v2_player(client, "Başka Biri")
    assert client.patch("/api/v2/me", json={"nickname": "boğaz kaplanı"}, headers=auth(other)).status_code == 409
    # The owner may keep (re-save) their own name.
    assert client.patch("/api/v2/me", json={"nickname": "Boğaz Kaplanı"}, headers=auth(token)).status_code == 200
    # Deleting frees the name.
    assert client.delete("/api/v2/me", headers=auth(token)).status_code == 200
    assert client.post("/api/v2/players", json={"nickname": "Boğaz Kaplanı"}).status_code == 200


def test_claim_flow(client):
    p = legacy_player(client, "Eski Hesap")
    assert client.post("/api/v2/auth/claim", json={"player_id": p["id"], "friend_code": "ZZZZZZ"}).status_code == 404
    assert client.post("/api/v2/auth/claim", json={"player_id": "000000000000000000000000", "friend_code": p["friend_code"]}).status_code == 404
    r = client.post("/api/v2/auth/claim", json={"player_id": p["id"], "friend_code": p["friend_code"].lower()})
    assert r.status_code == 200, r.text
    assert r.json()["player"]["id"] == p["id"] and len(r.json()["player"]["public_id"]) == 16
    assert client.post("/api/v2/auth/claim", json={"player_id": p["id"], "friend_code": p["friend_code"]}).status_code == 409


def test_transfer_code(client):
    token, player = v2_player(client)
    code = client.post("/api/v2/me/transfer-code", headers=auth(token)).json()["code"]
    r = client.post("/api/v2/auth/transfer", json={"code": code.lower().replace("-", " ")})
    assert r.status_code == 200 and r.json()["player"]["id"] == player["id"]
    new_token = r.json()["token"]
    assert client.get("/api/v2/me", headers=auth(new_token)).status_code == 200
    assert client.get("/api/v2/me", headers=auth(token)).status_code == 200  # old device keeps working
    assert client.post("/api/v2/auth/transfer", json={"code": code}).status_code == 404


def test_recovery_code(client, raw_db):
    """2.0.3: a permanent code the player writes down; it brings the account back after the
    game was uninstalled or the phone is gone, any number of times, until a new one is made."""
    assert client.get("/api/v2/meta").json()["features"]["recovery"] is True
    token, player = v2_player(client, "Kurtarılan")
    assert client.get("/api/v2/me/recovery-code").status_code == 401
    assert client.get("/api/v2/me/recovery-code", headers=auth(token)).json()["exists"] is False
    code = client.post("/api/v2/me/recovery-code", headers=auth(token)).json()["code"]
    assert len(code.replace("-", "")) == 16
    status = client.get("/api/v2/me/recovery-code", headers=auth(token)).json()
    assert status["exists"] is True and status["created_at"]
    # Only a hash is stored on the server.
    rec = raw_db.recovery_codes.find_one({"player_id": player["id"]})
    assert rec and code.replace("-", "") not in str(rec)
    # It does not expire and works more than once (typed in lower case, with spaces).
    for _ in range(2):
        r = client.post("/api/v2/auth/recover", json={"code": code.lower().replace("-", " ")})
        assert r.status_code == 200, r.text
        assert r.json()["player"]["id"] == player["id"]
        assert client.get("/api/v2/me", headers=auth(r.json()["token"])).json()["nickname"] == "Kurtarılan"
    # Recovery and transfer codes are separate.
    assert client.post("/api/v2/auth/transfer", json={"code": code}).status_code == 404
    assert client.post("/api/v2/auth/recover", json={"code": "ABCD-EFGH-JKLM"}).status_code == 404
    # A new code replaces the old one.
    new = client.post("/api/v2/me/recovery-code", headers=auth(token)).json()["code"]
    assert new != code
    assert client.post("/api/v2/auth/recover", json={"code": code}).status_code == 404
    assert client.post("/api/v2/auth/recover", json={"code": new}).status_code == 200
    # Deleting the account deletes the code.
    assert client.delete("/api/v2/me", headers=auth(token)).json() == {"ok": True}
    assert raw_db.recovery_codes.count_documents({"player_id": player["id"]}) == 0
    assert client.post("/api/v2/auth/recover", json={"code": new}).status_code == 404


def test_run_accepted_and_idempotent(client, raw_db):
    token, _ = v2_player(client)
    run, body, res = play(client, raw_db, token, score=1700, coins=200, distance=1500, seconds=60, revives=1)
    assert res["accepted"] is True and res["new_record"] is True and res["player"]["high_score"] == 1700
    again = client.post(f"/api/v2/runs/{run['run_id']}/finish", json=body, headers=auth(token))
    assert again.status_code == 200 and again.json()["accepted"] is True
    assert again.json()["player"]["runs"] == 1  # not counted twice
    changed = dict(body, score=1600)
    assert client.post(f"/api/v2/runs/{run['run_id']}/finish", json=changed, headers=auth(token)).status_code == 409


def test_run_of_another_player_is_not_found(client, raw_db):
    token_a, _ = v2_player(client, "Oyuncu A")
    token_b, _ = v2_player(client, "Oyuncu B")
    run = client.post("/api/v2/runs", json={}, headers=auth(token_a)).json()
    body = {"score": 10, "coins": 0, "distance": 10, "duration_ms": 5000}
    assert client.post(f"/api/v2/runs/{run['run_id']}/finish", json=body, headers=auth(token_b)).status_code == 404


def test_implausible_runs_flag_and_hide(client, raw_db):
    token, player = v2_player(client, "Şüpheli")
    _, _, ok = play(client, raw_db, token, score=500, coins=10, distance=400, seconds=30)
    assert ok["accepted"]
    for _ in range(3):
        _, _, bad = play(client, raw_db, token, score=900_000, coins=10, distance=450_000, seconds=30)
        assert bad["accepted"] is False and "distance_time" in bad["reasons"]
    me = client.get("/api/v2/me", headers=auth(token)).json()
    assert me["high_score"] == 500 and me["hidden"] is True
    board = client.get("/api/v2/leaderboard").json()["top"]
    assert all(r["public_id"] != player["public_id"] for r in board)


def test_friends_presence_block_and_report(client):
    ta, a = v2_player(client, "Ayla")
    tb, b = v2_player(client, "Baran")
    r = client.post("/api/v2/me/friends", json={"friend_code": b["friend_code"]}, headers=auth(ta))
    assert r.status_code == 200 and r.json()["public_id"] == b["public_id"] and "friend_code" not in r.json()
    assert client.post("/api/v2/me/heartbeat", headers=auth(tb)).json()["online"] >= 1
    friends = client.get("/api/v2/me/friends", headers=auth(ta)).json()
    assert friends["friends"][0]["online"] is True and len(friends["board"]) == 2

    assert client.post(f"/api/v2/me/blocks/{a['public_id']}", headers=auth(tb)).json() == {"ok": True}
    assert client.get("/api/v2/me/friends", headers=auth(ta)).json()["friends"] == []
    assert client.post("/api/v2/me/friends", json={"friend_code": b["friend_code"]}, headers=auth(ta)).status_code == 404
    assert [p["public_id"] for p in client.get("/api/v2/me/blocks", headers=auth(tb)).json()] == [a["public_id"]]
    client.delete(f"/api/v2/me/blocks/{a['public_id']}", headers=auth(tb))
    assert client.post("/api/v2/me/friends", json={"friend_code": b["friend_code"]}, headers=auth(ta)).status_code == 200

    rep = client.post("/api/v2/reports", json={"public_id": b["public_id"], "reason": "nickname"}, headers=auth(ta))
    assert rep.status_code == 200
    assert client.post("/api/v2/reports", json={"public_id": a["public_id"], "reason": "other"}, headers=auth(ta)).status_code == 400
    assert client.delete(f"/api/v2/me/friends/{b['public_id']}", headers=auth(ta)).json() == {"ok": True}


def test_leaderboard_v2_with_my_rank(client, raw_db):
    t1, p1 = v2_player(client, "Lider")
    t2, p2 = v2_player(client, "Takipçi")
    play(client, raw_db, t1, score=2000, coins=50, distance=1500, seconds=60)
    play(client, raw_db, t2, score=1000, coins=50, distance=900, seconds=60)
    data = client.get("/api/v2/leaderboard?limit=10", headers=auth(t2)).json()
    assert [r["public_id"] for r in data["top"]][:2] == [p1["public_id"], p2["public_id"]]
    assert data["me"]["rank"] == 2 and data["me"]["is_me"] is True
    assert "friend_code" not in data["top"][0]


def test_delete_account_cascades(client, raw_db):
    ta, a = v2_player(client, "Gidecek")
    tb, b = v2_player(client, "Kalacak")
    client.post("/api/v2/me/friends", json={"friend_code": b["friend_code"]}, headers=auth(ta))
    play(client, raw_db, ta, score=300, coins=5, distance=250, seconds=20)
    assert client.delete("/api/v2/me", headers=auth(ta)).json() == {"ok": True}
    assert client.get("/api/v2/me", headers=auth(ta)).status_code == 401
    assert client.get("/api/v2/me/friends", headers=auth(tb)).json()["friends"] == []
    assert raw_db.runs.count_documents({"player_id": a["id"]}) == 0
    assert raw_db.credentials.count_documents({"player_id": a["id"]}) == 0
    assert raw_db.players.count_documents({"public_id": a["public_id"]}) == 0


def test_missions_progress_and_claim(client, raw_db):
    token, _ = v2_player(client, "Görevci")
    missions = client.get("/api/v2/me/missions", headers=auth(token)).json()
    assert len(missions["missions"]) == 3
    # finish one big, plausible run that completes every per-run and most per-day missions
    play(client, raw_db, token, score=8000, coins=900, distance=8000, seconds=600, stats={"jumps": 90, "rolls": 70, "powerups": 12})
    after = client.get("/api/v2/me/missions", headers=auth(token)).json()["missions"]
    done = [m for m in after if m["progress"] >= m["target"]]
    assert done, after
    claim = client.post(f"/api/v2/me/missions/{done[0]['id']}/claim", headers=auth(token))
    assert claim.status_code == 200, claim.text
    assert claim.json()["reward_keys"] + claim.json()["reward_coins"] > 0
    assert client.post(f"/api/v2/me/missions/{done[0]['id']}/claim", headers=auth(token)).status_code == 409


def test_welcome_pack_once(client):
    token, _ = v2_player(client)
    first = client.post("/api/v2/me/grants/welcome", json={}, headers=auth(token)).json()
    assert first == {"granted": True, "keys": 50, "already": False}
    assert client.post("/api/v2/me/grants/welcome", json={}, headers=auth(token)).json()["already"] is True
    token2, _ = v2_player(client, "Eski Abone")
    legacy = client.post("/api/v2/me/grants/welcome", json={"local_granted": True}, headers=auth(token2)).json()
    assert legacy == {"granted": False, "keys": 0, "already": False}


def test_cloud_save_revisions(client):
    token, _ = v2_player(client)
    assert client.get("/api/v2/me/save", headers=auth(token)).json()["rev"] == 0
    s1 = client.put("/api/v2/me/save", json={"rev": 0, "data": {"districts": ["istiklal"]}}, headers=auth(token))
    assert s1.status_code == 200 and s1.json()["rev"] == 1
    assert client.put("/api/v2/me/save", json={"rev": 0, "data": {"x": 1}}, headers=auth(token)).status_code == 409
    s2 = client.put("/api/v2/me/save", json={"rev": 1, "data": {"districts": ["istiklal", "galata"]}}, headers=auth(token))
    assert s2.json()["rev"] == 2
    assert client.get("/api/v2/me/save", headers=auth(token)).json()["data"]["districts"] == ["istiklal", "galata"]
    big = {"blob": "x" * 9000}
    assert client.put("/api/v2/me/save", json={"rev": 2, "data": big}, headers=auth(token)).status_code == 422


def test_rate_limit(make_client):
    limited = make_client(rate_limit=True)
    codes = [limited.post("/api/v2/players", json={"nickname": f"Oyuncu {i}"}).status_code for i in range(6)]
    assert codes[:5] == [200] * 5 and codes[5] == 429


def test_reserved_nickname_and_admin_reset(make_client):
    import uuid

    from app.config import Settings, _reserved
    from app.main import create_app
    from fastapi.testclient import TestClient

    secret = "test-admin-secret-" + uuid.uuid4().hex
    owner_token, owner = v2_player_on(make_client, "Sahip")
    # Build a second app on the same database with reserved names and the admin secret.
    client = make_client.last
    settings = Settings(
        mongo_url=client.app.state.settings.mongo_url,
        db_name=client.app.state.settings.db_name,
        allowed_origins=(),
        rate_limit_enabled=False,
        presence_enabled=False,
        admin_secret=secret,
        reserved_nicknames=_reserved(f"LenstedReal={owner['friend_code']}"),
    )
    with TestClient(create_app(settings)) as admin:
        assert admin.post("/api/v2/players", json={"nickname": "LenstedReal"}).status_code == 422
        assert admin.post("/api/v2/players", json={"nickname": "LENSTEDREAL Pro"}).status_code == 422
        r = admin.patch("/api/v2/me", json={"nickname": "LenstedReal"}, headers=auth(owner_token))
        assert r.status_code == 200 and r.json()["nickname"] == "LenstedReal"
        other_token, _ = v2_player(admin, "Test Hesabı")
        assert admin.get("/api/v2/admin/players").status_code == 401
        assert admin.get("/api/v2/admin/players", headers={"X-Admin-Secret": "wrong"}).status_code == 401
        head = {"X-Admin-Secret": secret}
        assert admin.get("/api/v2/admin/players", headers=head).json()["total"] == 2
        gone_token, _ = v2_player(admin, "Eski Test")
        d = admin.post("/api/v2/admin/delete-players", json={"nicknames": ["ESKİ TEST"], "dry_run": True}, headers=head).json()
        assert d["deleted"] == 1 and d["players"][0]["nickname"] == "Eski Test" and d["archive_id"] is None
        d = admin.post("/api/v2/admin/delete-players", json={"nicknames": ["eski test"], "dry_run": False}, headers=head).json()
        assert d["deleted"] == 1 and d["archive_id"]
        assert admin.get("/api/v2/me", headers=auth(gone_token)).status_code == 401
        assert admin.get("/api/v2/admin/players", headers=head).json()["total"] == 2
        dry = admin.post("/api/v2/admin/reset-world", json={"keep": [owner["friend_code"].lower()], "dry_run": True}, headers=head).json()
        assert dry["deleted"] == 1 and dry["freed_nicknames"] == ["Test Hesabı"] and dry["archive_id"] is None
        assert admin.get("/api/v2/admin/players", headers=head).json()["total"] == 2
        done = admin.post("/api/v2/admin/reset-world", json={"keep": [owner["friend_code"]], "dry_run": False}, headers=head).json()
        assert done["deleted"] == 1 and done["archive_id"]
        assert admin.get("/api/v2/admin/players", headers=head).json()["total"] == 1
        assert admin.get("/api/v2/me", headers=auth(other_token)).status_code == 401
        assert admin.get("/api/v2/me", headers=auth(owner_token)).status_code == 200
        res = admin.post("/api/v2/admin/restore-world", json={"archive_id": done["archive_id"]}, headers=head).json()
        assert res["restored_players"] == 1
        assert admin.get("/api/v2/me", headers=auth(other_token)).status_code == 200
    # Admin routes do not exist without the secret.
    assert client.get("/api/v2/admin/players", headers={"X-Admin-Secret": secret}).status_code == 404


def v2_player_on(make_client, nick):
    client = make_client()
    make_client.last = client
    return v2_player(client, nick)


def test_admin_transfer_code_recovers_a_lost_account(make_client):
    """The game was uninstalled (or the phone is gone): the owner makes the transfer code
    the old device can no longer make, and the new install gets the whole account back."""
    import uuid

    from app.config import Settings
    from app.main import create_app
    from fastapi.testclient import TestClient

    secret = "test-admin-secret-" + uuid.uuid4().hex
    _, old = v2_player_on(make_client, "Kayıp Koşucu")
    client = make_client.last
    settings = Settings(
        mongo_url=client.app.state.settings.mongo_url,
        db_name=client.app.state.settings.db_name,
        allowed_origins=(),
        rate_limit_enabled=False,
        presence_enabled=False,
        admin_secret=secret,
    )
    with TestClient(create_app(settings)) as admin:
        head = {"X-Admin-Secret": secret}
        assert admin.post("/api/v2/admin/transfer-code", json={"nickname": "Kayıp Koşucu"}).status_code == 401
        assert admin.post("/api/v2/admin/transfer-code", json={}, headers=head).status_code == 422
        assert admin.post("/api/v2/admin/transfer-code", json={"nickname": "Böyle Biri Yok"}, headers=head).status_code == 404
        # By nickname, folded like everywhere else (case, Turkish letters, spacing).
        r = admin.post("/api/v2/admin/transfer-code", json={"nickname": "KAYIP KOŞUCU"}, headers=head)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["player"]["friend_code"] == old["friend_code"] and body["player"]["nickname"] == "Kayıp Koşucu"
        # The reinstalled game enters the code and is that player again; the code works once.
        got = admin.post("/api/v2/auth/transfer", json={"code": body["code"]})
        assert got.status_code == 200 and got.json()["player"]["id"] == old["id"]
        assert admin.get("/api/v2/me", headers=auth(got.json()["token"])).json()["nickname"] == "Kayıp Koşucu"
        assert admin.post("/api/v2/auth/transfer", json={"code": body["code"]}).status_code == 404
        # By friend code too (any case).
        r = admin.post("/api/v2/admin/transfer-code", json={"friend_code": old["friend_code"].lower()}, headers=head)
        assert r.status_code == 200 and r.json()["player"]["id"] == old["id"]
    # Without ADMIN_SECRET the route does not exist.
    assert client.post("/api/v2/admin/transfer-code", json={"friend_code": old["friend_code"]}, headers={"X-Admin-Secret": secret}).status_code == 404


# ----------------------------------------------------------------- contest (2.0.6)
def test_contest_counts_players_and_ranks_clean_runs_only(client, raw_db):
    """The launch contest: progress is the number of accounts; the ranking only looks at
    runs without a revive, so keys (bought or earned) cannot buy a place."""
    c = client.get("/api/v2/contest")
    assert c.status_code == 200, c.text
    body = c.json()
    assert body["goal"] == 100_000 and body["unit"] == "players" and body["phase"] == "before" and body["top"] == []

    token, _ = v2_player(client, "Temiz Koşucu")
    other, _ = v2_player(client, "Devamlı Koşucu")
    play(client, raw_db, token, score=1200, coins=100, distance=1100, seconds=50)
    play(client, raw_db, other, score=1700, coins=200, distance=1500, seconds=60, revives=1)  # revived: higher but not clean
    play(client, raw_db, other, score=900, coins=90, distance=800, seconds=40)

    board = client.get("/api/v2/leaderboard").json()
    assert [p["nickname"] for p in board["top"]] == ["Devamlı Koşucu", "Temiz Koşucu"]  # world board: all runs

    client.app.state.contest_count = None  # the player count is cached for a minute
    c = client.get("/api/v2/contest", headers=auth(other)).json()
    assert c["count"] == 2
    assert [(r["nickname"], r["score"]) for r in c["top"]] == [("Temiz Koşucu", 1200), ("Devamlı Koşucu", 900)]
    assert c["me"]["rank"] == 2 and c["me"]["score"] == 900 and c["me"]["is_me"] is True
    assert c["top"][1]["is_me"] is True


def test_admin_contest_controls_goal_count_and_end_date(make_client):
    import uuid

    from app.config import Settings
    from app.main import create_app
    from fastapi.testclient import TestClient

    secret = "test-admin-secret-" + uuid.uuid4().hex
    v2_player_on(make_client, "Yarışmacı")
    client = make_client.last
    settings = Settings(
        mongo_url=client.app.state.settings.mongo_url,
        db_name=client.app.state.settings.db_name,
        allowed_origins=(),
        rate_limit_enabled=False,
        presence_enabled=False,
        admin_secret=secret,
    )
    assert client.post("/api/v2/admin/contest", json={"goal": 5}).status_code == 404  # no secret configured here
    with TestClient(create_app(settings)) as admin:
        head = {"X-Admin-Secret": secret}
        assert admin.post("/api/v2/admin/contest", json={"goal": 5}).status_code == 401
        cfg = admin.post("/api/v2/admin/contest", json={"goal": 5, "count_override": 7}, headers=head).json()
        assert cfg["goal"] == 5 and cfg["count_override"] == 7 and cfg["players"] == 1 and cfg["phase"] == "live"
        pub = admin.get("/api/v2/contest").json()
        assert pub["count"] == 7 and pub["unit"] == "installs" and pub["phase"] == "live" and pub["ends_at"] is None
        # The end date is announced; once it passes the contest is over.
        past = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()
        cfg = admin.post("/api/v2/admin/contest", json={"ends_at": past}, headers=head).json()
        assert cfg["phase"] == "ended"
        cfg = admin.post("/api/v2/admin/contest", json={"clear_ends_at": True, "clear_count_override": True}, headers=head).json()
        assert cfg["count_override"] is None and cfg["ends_at"] is None and cfg["phase"] == "before"
        pub = admin.get("/api/v2/contest").json()
        assert pub["count"] == 1 and pub["unit"] == "players"


def test_contest_winner_is_decided_once_and_only_they_see_the_claim_code(make_client):
    """After the announced end: the first place of the clean-run board is frozen, the
    winner's own game gets the claim code for the e-mail, everyone else only the name;
    a better clean run after the end changes nothing."""
    import uuid

    from app.config import Settings
    from app.main import create_app
    from fastapi.testclient import TestClient

    secret = "test-admin-secret-" + uuid.uuid4().hex
    winner_token, _ = v2_player_on(make_client, "Şampiyon")
    client = make_client.last
    from pymongo import MongoClient

    raw_db = MongoClient(client.app.state.settings.mongo_url, tz_aware=True)[client.app.state.settings.db_name]
    other_token, _ = v2_player(client, "İkinci")
    play(client, raw_db, winner_token, score=1200, coins=100, distance=1100, seconds=50)
    play(client, raw_db, other_token, score=1000, coins=90, distance=900, seconds=45)

    settings = Settings(
        mongo_url=client.app.state.settings.mongo_url,
        db_name=client.app.state.settings.db_name,
        allowed_origins=(),
        rate_limit_enabled=False,
        presence_enabled=False,
        admin_secret=secret,
    )
    with TestClient(create_app(settings)) as admin:
        head = {"X-Admin-Secret": secret}
        past = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()
        cfg = admin.post("/api/v2/admin/contest", json={"ends_at": past}, headers=head).json()
        assert cfg["phase"] == "ended" and cfg["winner"]["nickname"] == "Şampiyon" and len(cfg["winner"]["claim_code"]) == 8
        code = cfg["winner"]["claim_code"]
        # Review material for the owner: the winner's runs, all accepted, none revived.
        assert cfg["winner"]["runs"] == 1 and cfg["winner"]["flags"] == 0 and len(cfg["winner"]["friend_code"]) == 6
        assert [(r["score"], r["revives"], r["accepted"]) for r in cfg["winner"]["recent_runs"]] == [(1200, 0, True)]

        mine = client.get("/api/v2/contest", headers=auth(winner_token)).json()
        assert mine["phase"] == "ended" and mine["winner"]["is_me"] is True and mine["winner"]["claim_code"] == code
        theirs = client.get("/api/v2/contest", headers=auth(other_token)).json()
        assert theirs["winner"]["nickname"] == "Şampiyon" and theirs["winner"]["is_me"] is False and theirs["winner"]["claim_code"] is None
        nobody = client.get("/api/v2/contest").json()
        assert nobody["winner"]["claim_code"] is None

        # Too late: a higher clean run after the end neither enters the board nor changes the winner.
        client.app.state.contest_accepts = None  # the "still accepting" answer is cached briefly
        play(client, raw_db, other_token, score=1600, coins=120, distance=1400, seconds=60)
        after = client.get("/api/v2/contest", headers=auth(other_token)).json()
        assert after["winner"]["nickname"] == "Şampiyon" and after["me"]["score"] == 1000
        assert client.get("/api/v2/leaderboard", headers=auth(other_token)).json()["me"]["high_score"] == 1600  # world board still moves

        # Disqualification path: the owner clears the decision; the next request decides again.
        cfg = admin.post("/api/v2/admin/contest", json={"clear_winner": True}, headers=head).json()
        assert cfg["winner"]["nickname"] == "Şampiyon" and cfg["winner"]["claim_code"] != code
