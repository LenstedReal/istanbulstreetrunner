"""3.0.0: permanent contest cancellation and the one-time welcome pack (pure; no database)."""
from datetime import datetime, timedelta, timezone

from app.revenuecat import order_root, premium_order
from app.services import CONTEST_CANCELLED, contest_cancelled, contest_tab_visible, grant_mark

NOW = datetime(2026, 12, 17, 18, 0, tzinfo=timezone.utc)


def test_active_contest_tab_follows_enabled_only():
    assert contest_tab_visible({"enabled": True, "status": "active"}, NOW) is True
    assert contest_tab_visible({"enabled": False, "status": "active"}, NOW) is False
    assert contest_tab_visible({}, NOW) is True  # old document without the 3.0.0 fields


def test_cancelled_tab_is_shown_until_the_server_date_only():
    cfg = {"enabled": True, "status": CONTEST_CANCELLED, "tab_visible_until": NOW + timedelta(days=4)}
    assert contest_cancelled(cfg) is True
    assert contest_tab_visible(cfg, NOW) is True
    assert contest_tab_visible(cfg, NOW + timedelta(days=4)) is False
    assert contest_tab_visible({**cfg, "tab_visible_until": None}, NOW) is False  # no date: hidden at once
    assert contest_tab_visible({**cfg, "enabled": False}, NOW) is False
    naive = {**cfg, "tab_visible_until": (NOW + timedelta(hours=1)).replace(tzinfo=None)}
    assert contest_tab_visible(naive, NOW) is True  # naive dates are UTC


def test_order_root_drops_the_renewal_suffix():
    assert order_root("GPA.6801-7988-0152-76034") == "GPA.6801-7988-0152-76034"
    assert order_root("GPA.6801-7988-0152-76034..0") == "GPA.6801-7988-0152-76034"
    assert order_root("GPA.6801-7988-0152-76034..12") == "GPA.6801-7988-0152-76034"
    assert order_root("") is None and order_root(None) is None and order_root("..3") is None


def test_premium_order_reads_the_subscription_behind_the_entitlement():
    data = {
        "subscriber": {
            "entitlements": {"premium": {"product_identifier": "premium_monthly", "expires_date": "2027-01-01T00:00:00Z"}},
            "subscriptions": {"premium_monthly": {"store_transaction_id": "GPA.1111-2222-3333-44444..2"}, "other": {"store_transaction_id": "GPA.9"}},
        }
    }
    assert premium_order(data) == "GPA.1111-2222-3333-44444"
    assert premium_order({"subscriber": {}}) is None
    assert premium_order({}) is None


def test_grant_mark_is_one_way_stable_and_keyed():
    a = grant_mark("pepper-1", "welcome", "GPA.1")
    assert a == grant_mark("pepper-1", "welcome", "GPA.1") and len(a) == 64
    assert "GPA" not in a
    assert a != grant_mark("pepper-2", "welcome", "GPA.1")
    assert a != grant_mark("pepper-1", "welcome", "GPA.2")
    assert a != grant_mark("pepper-1", "other", "GPA.1")
    assert grant_mark(None, "welcome", "GPA.1") != a
