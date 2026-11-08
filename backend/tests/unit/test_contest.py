"""Contest phase rules (pure; no database)."""
from datetime import datetime, timedelta, timezone

from app.services import contest_phase

NOW = datetime(2026, 11, 8, 18, 0, tzinfo=timezone.utc)


def test_before_the_goal_the_contest_has_not_started():
    assert contest_phase(99_999, 100_000, None, NOW) == "before"
    assert contest_phase(0, 100_000, None, NOW) == "before"


def test_reaching_the_goal_makes_it_live_even_before_an_end_date_is_announced():
    assert contest_phase(100_000, 100_000, None, NOW) == "live"
    assert contest_phase(150_000, 100_000, NOW + timedelta(days=30), NOW) == "live"


def test_an_announced_end_date_runs_the_contest_until_it_passes():
    assert contest_phase(10, 100_000, NOW + timedelta(days=1), NOW) == "live"  # owner started it by hand
    assert contest_phase(10, 100_000, NOW - timedelta(seconds=1), NOW) == "ended"
    assert contest_phase(200_000, 100_000, NOW, NOW) == "ended"


def test_a_naive_end_date_is_read_as_utc():
    assert contest_phase(0, 1, NOW.replace(tzinfo=None) - timedelta(minutes=1), NOW) == "ended"
