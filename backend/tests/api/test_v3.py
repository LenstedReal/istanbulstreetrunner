"""3.0.0 against a real MongoDB: permanent contest cancellation and the welcome pack that a
deleted-and-recreated account cannot take twice."""
import uuid
from datetime import datetime, timedelta, timezone

from .conftest import auth
from .test_v2 import play, v2_player, v2_player_on


def _admin_settings(client, **extra):
    from app.config import Settings

    base = client.app.state.settings
    return Settings(
        mongo_url=base.mongo_url,
        db_name=base.db_name,
        allowed_origins=(),
        rate_limit_enabled=False,
        presence_enabled=False,
        **extra,
    )


def test_cancelled_contest_freezes_ranking_hides_winner_and_keeps_records(make_client):
    from app.main import create_app
    from fastapi.testclient import TestClient
    from pymongo import MongoClient

    secret = "test-admin-secret-" + uuid.uuid4().hex
    token, me = v2_player_on(make_client, "İptal Koşucu")
    client = make_client.last
    raw_db = MongoClient(client.app.state.settings.mongo_url, tz_aware=True)[client.app.state.settings.db_name]
    play(client, raw_db, token, score=1200, coins=100, distance=1100, seconds=50)
    assert raw_db.players.find_one({"public_id": me["public_id"]})["clean_score"] == 1200

    with TestClient(create_app(_admin_settings(client, admin_secret=secret))) as admin:
        head = {"X-Admin-Secret": secret}
        assert admin.post("/api/v2/admin/contest/cancel", json={"confirm": "yes"}, headers=head).status_code == 400
        assert admin.post("/api/v2/admin/contest/cancel", json={"confirm": "CANCEL_PERMANENTLY"}).status_code == 401
        until = (datetime.now(timezone.utc) + timedelta(days=4)).isoformat()
        cfg = admin.post("/api/v2/admin/contest/cancel", json={"confirm": "CANCEL_PERMANENTLY", "tab_visible_until": until}, headers=head).json()
        assert cfg["status"] == "cancelled_permanently" and cfg["phase"] == "cancelled" and cfg["tab_visible"] is True
        assert cfg["notice_version"] == "3.0.0" and cfg["cancelled_at"] and cfg["winner"] is None
        first_at = cfg["cancelled_at"]

        # Public view: cancelled, tab still visible, no ranking, no winner; older apps see "before".
        client.app.state.contest_accepts = None
        pub = client.get("/api/v2/contest", headers=auth(token)).json()
        assert pub["status"] == "cancelled_permanently" and pub["phase"] == "before" and pub["enabled"] is True
        assert pub["top"] == [] and pub["me"] is None and pub["winner"] is None and pub["count"] >= 1

        # No new contest score, but the world board keeps working.
        play(client, raw_db, token, score=1900, coins=150, distance=1700, seconds=70)
        doc = raw_db.players.find_one({"public_id": me["public_id"]})
        assert doc["clean_score"] == 1200 and doc["high_score"] == 1900

        # Even an end date in the past cannot produce a winner, and status cannot be reopened.
        past = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()
        cfg = admin.post("/api/v2/admin/contest", json={"ends_at": past, "goal": 1}, headers=head).json()
        assert cfg["phase"] == "cancelled" and cfg["winner"] is None and cfg["goal"] == 100_000
        assert raw_db.settings.find_one({"_id": "contest"}).get("winner") is None

        # Repeating the cancellation keeps the first date; moving the tab date hides the tab.
        cfg = admin.post("/api/v2/admin/contest/cancel", json={"confirm": "CANCEL_PERMANENTLY", "tab_visible_until": past}, headers=head).json()
        assert cfg["cancelled_at"] == first_at and cfg["tab_visible"] is False
        pub = client.get("/api/v2/contest").json()
        assert pub["enabled"] is False and pub["tab_visible"] is False and pub["status"] == "cancelled_permanently"

        # Nothing was deleted.
        assert raw_db.players.count_documents({}) == 1 and raw_db.runs.count_documents({}) == 2


def test_welcome_pack_is_not_given_again_after_account_deletion(make_client, monkeypatch):
    from app import revenuecat
    from app.main import create_app
    from fastapi.testclient import TestClient

    first = make_client()
    async def fake(secret, app_user_id):  # same Google Play subscription, restored on the new account
        return True, "GPA.1111-2222-3333-44444"
    monkeypatch.setattr(revenuecat, "premium_with_order", fake)

    settings = _admin_settings(first, revenuecat_secret="sk_test", grant_pepper="pepper-" + uuid.uuid4().hex)
    with TestClient(create_app(settings)) as c:
        token, _ = v2_player(c, "Abone Bir")
        out = c.post("/api/v2/me/grants/welcome", json={}, headers=auth(token)).json()
        assert out == {"granted": True, "keys": 50, "already": False}
        assert c.delete("/api/v2/me", headers=auth(token)).json() == {"ok": True}

        token2, _ = v2_player(c, "Abone İki")
        again = c.post("/api/v2/me/grants/welcome", json={}, headers=auth(token2)).json()
        assert again == {"granted": False, "keys": 0, "already": True}
        assert c.post("/api/v2/me/grants/welcome", json={}, headers=auth(token2)).json()["already"] is True

        # A different purchase (a genuinely new subscription) is a new pack.
        async def other(secret, app_user_id):
            return True, "GPA.9999-8888-7777-66666..0"
        monkeypatch.setattr(revenuecat, "premium_with_order", other)
        token3, _ = v2_player(c, "Abone Üç")
        assert c.post("/api/v2/me/grants/welcome", json={}, headers=auth(token3)).json()["granted"] is True

        # The kept marks hold no player data.
        from pymongo import MongoClient

        raw = MongoClient(settings.mongo_url)[settings.db_name]
        marks = list(raw.grant_marks.find({}))
        assert len(marks) == 2 and all(set(m) == {"_id", "kind", "at"} and "GPA" not in m["_id"] for m in marks)


def test_welcome_pack_needs_the_store_check_in_production(make_client):
    from app.main import create_app
    from fastapi.testclient import TestClient

    first = make_client()
    with TestClient(create_app(_admin_settings(first))) as c:  # no RevenueCat key, not a test server
        token, _ = v2_player(c, "Kontrolsüz")
        r = c.post("/api/v2/me/grants/welcome", json={}, headers=auth(token))
        assert r.status_code == 503  # the app keeps it pending; never a free pack


def test_welcome_pack_without_subscription_is_refused(make_client, monkeypatch):
    from app import revenuecat
    from app.main import create_app
    from fastapi.testclient import TestClient

    first = make_client()
    async def none(secret, app_user_id):
        return False, None
    monkeypatch.setattr(revenuecat, "premium_with_order", none)
    with TestClient(create_app(_admin_settings(first, revenuecat_secret="sk_test", grant_pepper="p"))) as c:
        token, _ = v2_player(c, "Abone Değil")
        assert c.post("/api/v2/me/grants/welcome", json={}, headers=auth(token)).status_code == 403
    # Store key set but GRANT_PEPPER missing: nothing is given (pending in the app).
    with TestClient(create_app(_admin_settings(first, revenuecat_secret="sk_test"))) as c:
        token, _ = v2_player(c, "Biberiyesiz")
        assert c.post("/api/v2/me/grants/welcome", json={}, headers=auth(token)).status_code == 503


def test_notice_ack_is_kept_on_the_account(client):
    token, _ = v2_player(client, "Okuyan")
    assert client.get("/api/v2/me", headers=auth(token)).json()["notice_acks"] == []
    assert client.post("/api/v2/me/notices/contest_cancel_3.0.0/ack").status_code == 401
    assert client.post("/api/v2/me/notices/bilinmeyen/ack", headers=auth(token)).status_code == 404
    out = client.post("/api/v2/me/notices/contest_cancel_3.0.0/ack", headers=auth(token)).json()
    assert out == {"notice_acks": ["contest_cancel_3.0.0"]}
    client.post("/api/v2/me/notices/contest_cancel_3.0.0/ack", headers=auth(token))  # twice: still one
    assert client.get("/api/v2/me", headers=auth(token)).json()["notice_acks"] == ["contest_cancel_3.0.0"]


def test_terms_acceptance_is_kept_with_its_first_date(client, raw_db):
    token, _ = v2_player(client, "Kabul Eden")
    out = client.post("/api/v2/me/notices/terms_2026_12/ack", headers=auth(token)).json()
    assert out == {"notice_acks": ["terms_2026_12"]}
    first = raw_db.players.find_one({"nickname": "Kabul Eden"})["terms_accepted_at"]
    client.post("/api/v2/me/notices/terms_2026_12/ack", headers=auth(token))  # twice: the first date stays
    assert raw_db.players.find_one({"nickname": "Kabul Eden"})["terms_accepted_at"] == first


def test_run_sent_before_its_session_covers_it_is_refused_without_flag(client, raw_db):
    """3.0.0: a run played while the free server was waking gets its session late. Sent too early it
    gets 425 (nothing stored, nothing flagged); sent once the session covers it, it is ranked."""
    from .test_v2 import backdate_run

    token, _ = v2_player(client, "Uyanan Sunucu")
    run = client.post("/api/v2/runs", json={"client_version": "3.0.0"}, headers=auth(token)).json()
    body = {"score": 800, "coins": 20, "distance": 700, "duration_ms": 60_000, "revives": 0, "stats": {}}
    early = client.post(f"/api/v2/runs/{run['run_id']}/finish", json=body, headers=auth(token))
    assert early.status_code == 425, early.text
    stored = raw_db.runs.find_one({"run_id": run["run_id"]})
    assert stored["status"] == "started"
    me = client.get("/api/v2/me", headers=auth(token)).json()
    assert me["hidden"] is False and me["high_score"] == 0
    assert raw_db.players.find_one({"public_id": me["public_id"]}).get("flags", 0) == 0
    backdate_run(raw_db, run["run_id"], 58)
    ok = client.post(f"/api/v2/runs/{run['run_id']}/finish", json=body, headers=auth(token))
    assert ok.status_code == 200, ok.text
    assert ok.json()["accepted"] is True


def test_a_run_left_open_for_hours_is_refused_but_not_suspicious(client, raw_db):
    """The game left open (or a phone offline) for over three hours: no score, but also no flag, however often."""
    from .test_v2 import backdate_run

    token, me = v2_player(client, "Uzun Mola")
    for _ in range(4):
        run = client.post("/api/v2/runs", json={"client_version": "3.0.1"}, headers=auth(token)).json()
        backdate_run(raw_db, run["run_id"], 4 * 3600)
        body = {"score": 300, "coins": 5, "distance": 200, "duration_ms": 20_000, "revives": 0, "stats": {}}
        out = client.post(f"/api/v2/runs/{run['run_id']}/finish", json=body, headers=auth(token)).json()
        assert out["accepted"] is False and out["reasons"] == ["expired"]
    doc = raw_db.players.find_one({"public_id": me["public_id"]})
    assert doc.get("flags", 0) == 0 and not doc.get("hidden") and doc["high_score"] == 0
