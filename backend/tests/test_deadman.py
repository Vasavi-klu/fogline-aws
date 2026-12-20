from datetime import timedelta

import pytest

from app.config import get_settings
from app.deadman.checker import assess_fog_risk, check_trip, run_check
from app.models import HeartbeatRequest
from app.notifications.alerts import build_deadman_message
from app.utils import utcnow, parse_ts
from conftest import uid


@pytest.fixture
def risky(monkeypatch):
    """Fog-risk lookup returns 'risky' without hitting Open-Meteo."""
    monkeypatch.setattr("app.deadman.checker.assess_fog_risk", lambda trip: ("risky", "120 m estimated visibility (dense, live data)"))


@pytest.fixture
def counting_sns(aws, monkeypatch):
    calls = []
    real = aws.notifier.publish
    monkeypatch.setattr(aws.notifier, "publish", lambda *a, **k: (calls.append(a), real(*a, **k))[1])
    return calls


def test_heartbeat_updates_and_expiry_query(aws, trip):
    t, _ = trip
    now = utcnow()
    aws.trips.record_heartbeat(HeartbeatRequest(trip_id=t["trip_id"], latitude=16.4, longitude=80.5, accuracy_m=12))
    # not expired right now
    assert aws.trips.expired_heartbeats(int(now.timestamp()) - 120) == []
    # expired 3 minutes later
    exp = aws.trips.expired_heartbeats(int((now + timedelta(seconds=180)).timestamp()) - 120)
    assert [x["trip_id"] for x in exp] == [t["trip_id"]]
    assert exp[0]["last_latitude"] == 16.4


def test_heartbeat_on_ended_trip_conflicts(aws, trip):
    from app.database.trips import TripNotActive
    t, _ = trip
    aws.trips.end_trip(t["trip_id"])
    with pytest.raises(TripNotActive):
        aws.trips.record_heartbeat(HeartbeatRequest(trip_id=t["trip_id"], latitude=1, longitude=1))
    assert aws.trips.expired_heartbeats(int(utcnow().timestamp()) + 9999) == []  # left the monitor index


def test_expired_heartbeat_triggers_one_alert_and_dedupes(aws, trip, risky, counting_sns):
    t, _ = trip
    later = utcnow() + timedelta(seconds=get_settings().heartbeat_expiry_s + 30)
    out1 = run_check(aws, later)
    assert out1["candidates"] == 1 and out1["results"][0]["alert"]["status"] == "sent"
    out2 = run_check(aws, later + timedelta(minutes=1))   # next EventBridge tick
    assert out2["candidates"] == 0                         # left the sparse monitor index
    # even a forced re-check of the same lapse cannot double-send (deterministic event id + cooldown)
    again = check_trip(aws, t["trip_id"], later + timedelta(minutes=2))
    assert again["action"] == "skip"
    assert len(counting_sns) == 1
    assert aws.trips.get_trip(t["trip_id"])["deadman_status"] == "alerted"


def test_overlapping_checker_runs_send_once(aws, trip, risky, counting_sns):
    t, _ = trip
    later = utcnow() + timedelta(seconds=200)
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(4) as ex:
        list(ex.map(lambda _: check_trip(aws, t["trip_id"], later), range(4)))
    assert len(counting_sns) == 1


def test_recovered_heartbeat_is_not_alerted(aws, trip, risky, counting_sns):
    t, _ = trip
    aws.trips.record_heartbeat(HeartbeatRequest(trip_id=t["trip_id"], latitude=16.4, longitude=80.5))
    assert check_trip(aws, t["trip_id"], utcnow() + timedelta(seconds=10))["reason"] == "heartbeat_recovered"
    assert counting_sns == []


def test_no_consent_or_ended_trip_never_alerts(aws, trip, risky, counting_sns):
    t, _ = trip
    aws.trips.table.update_item(Key={"trip_id": t["trip_id"]}, UpdateExpression="SET consent_location_monitoring = :f",
                                ExpressionAttributeValues={":f": False})
    assert check_trip(aws, t["trip_id"], utcnow() + timedelta(seconds=500))["reason"] == "not_monitoring"
    assert counting_sns == []


def test_clear_conditions_suppress_alert(aws, trip, monkeypatch, counting_sns):
    t, _ = trip
    monkeypatch.setattr("app.deadman.checker.assess_fog_risk", lambda trip: ("clear", "8000 m (clear)"))
    r = check_trip(aws, t["trip_id"], utcnow() + timedelta(seconds=500))
    assert r["action"] == "suppressed" and counting_sns == []
    assert aws.trips.get_trip(t["trip_id"])["deadman_status"] == "expired_no_fog_risk"
    # heartbeat returning re-arms monitoring
    aws.trips.record_heartbeat(HeartbeatRequest(trip_id=t["trip_id"], latitude=16.4, longitude=80.5))
    assert aws.trips.get_trip(t["trip_id"])["deadman_status"] == "monitoring"


def test_sns_failure_keeps_monitoring_for_retry(aws, trip, risky, monkeypatch):
    from app.notifications.sns import NotificationError
    t, _ = trip
    monkeypatch.setattr(aws.notifier, "publish", lambda *a, **k: (_ for _ in ()).throw(NotificationError("down")))
    r = check_trip(aws, t["trip_id"], utcnow() + timedelta(seconds=500))
    assert r["alert"]["status"] == "failed"
    assert aws.trips.get_trip(t["trip_id"])["deadman_status"] == "monitoring"  # next tick retries


def test_message_never_implies_accident_and_uses_last_verified_location():
    now = utcnow()
    subject, body = build_deadman_message("Ravi", 16.30670, 80.43650, now, now, "120 m visibility")
    low = (subject + body).lower()
    assert "last verified location: 16.30670, 80.43650" in low
    assert "temporarily lost contact" in low and "accident" not in low.replace("something is wrong", "")
    assert "does not mean something is wrong" in low


def test_assess_fog_risk_uses_traveler_report_when_weather_down(settings, monkeypatch):
    from app.models import DataMode, VisibilityResult, DataMeta
    unavailable = VisibilityResult(segment_id="s", segment_name="s", latitude=1, longitude=1, available=False,
                                   meta=DataMeta(source="x", mode=DataMode.UNAVAILABLE, fetched_at="t"))
    monkeypatch.setattr("app.deadman.checker.fetch_visibility", lambda *a, **k: unavailable)
    base = {"last_latitude": 16.3, "last_longitude": 80.4, "segment_id": "NH16-GNT"}
    assert assess_fog_risk({**base, "fog_risk": "high"})[0] == "risky"
    assert assess_fog_risk({**base, "fog_risk": "unknown"})[0] == "unknown"
