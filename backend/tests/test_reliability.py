"""Idempotency, debouncing, concurrency, SNS failure handling (DynamoDB + SNS via moto)."""
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import boto3
import pytest
from botocore.exceptions import ClientError

from app.database.alerts import (OUTCOME_COOLDOWN, OUTCOME_DUPLICATE, OUTCOME_IN_PROGRESS, OUTCOME_RESERVED)
from app.models import ReportRequest
from app.notifications.alerts import ALERT_DELAY, authorize_alert, send_alert
from app.notifications.sns import NotificationError
from app.utils import utcnow
from conftest import iso_ago, uid


def _report(**kw):
    base = dict(event_id=uid(), report_type="fog", segment_id="NH16-GNT", visibility_m=80, reported_at=iso_ago(2))
    base.update(kw)
    return ReportRequest(**base)


# ------------------------------ report idempotency ---------------------------

def test_duplicate_event_id_returns_existing(aws):
    r = _report()
    item1, created1 = aws.reports.save_report(r)
    item2, created2 = aws.reports.save_report(r)
    assert created1 and not created2 and item1["report_id"] == item2["report_id"] == r.event_id


def test_concurrent_duplicate_reports_create_exactly_one(aws):
    r = _report()
    with ThreadPoolExecutor(8) as ex:
        results = list(ex.map(lambda _: aws.reports.save_report(r)[1], range(16)))
    assert results.count(True) == 1


def test_stale_and_missing_timestamp_reports_stored_as_rejected(aws):
    stale, _ = aws.reports.save_report(_report(reported_at=iso_ago(90)))
    missing, _ = aws.reports.save_report(_report(reported_at=None))
    assert stale["status"] == "rejected" and "stale_report" in stale["rejection_reason"]
    assert missing["status"] == "rejected" and missing["rejection_reason"] == "missing_or_invalid_timestamp"
    fresh, _ = aws.reports.save_report(_report())
    assert fresh["status"] == "accepted" and fresh["expires_at"] > fresh["received_epoch"]


def test_invalid_event_id_and_coordinates_rejected():
    with pytest.raises(ValueError):
        ReportRequest(event_id="not-a-uuid", segment_id="x")
    with pytest.raises(ValueError):
        ReportRequest(event_id=uid(), segment_id="x", latitude=123.0, longitude=10)
    with pytest.raises(ValueError):
        ReportRequest(event_id=uid(), report_type="stop", stop_id="p1")  # missing reported_status


# ------------------------------ alert reservation ----------------------------

def test_reserve_then_duplicate_same_event(aws, trip):
    t, _ = trip
    e = uid()
    assert aws.alerts.reserve(t["trip_id"], e, ALERT_DELAY).outcome == OUTCOME_RESERVED
    assert aws.alerts.reserve(t["trip_id"], e, ALERT_DELAY).outcome == OUTCOME_DUPLICATE


def test_concurrent_reservations_only_one_wins(aws, trip):
    t, _ = trip
    events = [uid() for _ in range(12)]
    with ThreadPoolExecutor(12) as ex:
        outcomes = list(ex.map(lambda e: aws.alerts.reserve(t["trip_id"], e, ALERT_DELAY).outcome, events))
    assert outcomes.count(OUTCOME_RESERVED) == 1
    assert set(outcomes) <= {OUTCOME_RESERVED, OUTCOME_IN_PROGRESS, OUTCOME_COOLDOWN}


def test_concurrent_same_event_sends_one_sns_message(aws, trip, monkeypatch):
    t, _ = trip
    published = []
    real = aws.notifier.publish
    monkeypatch.setattr(aws.notifier, "publish", lambda *a, **k: (published.append(1), real(*a, **k))[1])
    e = uid()

    def go(_):
        return send_alert(trips_repo=aws.trips, alerts=aws.alerts, notifier=aws.notifier, trip_id=t["trip_id"],
                          event_id=e, alert_type=ALERT_DELAY, subject="s", body="b")
    with ThreadPoolExecutor(8) as ex:
        res = list(ex.map(go, range(8)))
    assert len(published) == 1
    assert [r["status"] for r in res].count("sent") == 1


def test_cooldown_enforced_then_expires(aws, trip):
    t, _ = trip
    now = utcnow()
    r1 = send_alert(trips_repo=aws.trips, alerts=aws.alerts, notifier=aws.notifier, trip_id=t["trip_id"],
                    event_id=uid(), alert_type=ALERT_DELAY, subject="s", body="b", now=now)
    assert r1["status"] == "sent" and r1["cooldown_until"]
    r2 = send_alert(trips_repo=aws.trips, alerts=aws.alerts, notifier=aws.notifier, trip_id=t["trip_id"],
                    event_id=uid(), alert_type=ALERT_DELAY, subject="s", body="b", now=now + timedelta(minutes=29))
    assert r2["status"] == "suppressed_cooldown" and r2["sent"] is False
    r3 = send_alert(trips_repo=aws.trips, alerts=aws.alerts, notifier=aws.notifier, trip_id=t["trip_id"],
                    event_id=uid(), alert_type=ALERT_DELAY, subject="s", body="b", now=now + timedelta(minutes=31))
    assert r3["status"] == "sent"


def test_retry_of_sent_event_is_duplicate_not_resend(aws, trip):
    t, _ = trip
    e = uid()
    kw = dict(trips_repo=aws.trips, alerts=aws.alerts, notifier=aws.notifier, trip_id=t["trip_id"], event_id=e,
              alert_type=ALERT_DELAY, subject="s", body="b")
    assert send_alert(**kw)["status"] == "sent"
    again = send_alert(**kw)
    assert again["status"] == "duplicate" and again["sent"] is True


def test_sns_failure_marks_failed_and_retry_succeeds(aws, trip, monkeypatch):
    t, _ = trip
    e = uid()
    kw = dict(trips_repo=aws.trips, alerts=aws.alerts, notifier=aws.notifier, trip_id=t["trip_id"], event_id=e,
              alert_type=ALERT_DELAY, subject="s", body="b")
    real = aws.notifier.publish

    def boom(*a, **k):
        raise NotificationError("SNS publish failed: ClientError")
    monkeypatch.setattr(aws.notifier, "publish", boom)
    r1 = send_alert(**kw)
    assert r1["status"] == "failed" and r1["retry_safe"] is True
    assert aws.alerts.get_event(t["trip_id"], e)["status"] == "failed"
    # a failure must not start the 30-min cooldown
    monkeypatch.setattr(aws.notifier, "publish", real)
    r2 = send_alert(**kw)  # same event id, safe retry
    assert r2["status"] == "sent"
    assert aws.alerts.get_event(t["trip_id"], e)["attempts"] == 2


def test_pending_lease_blocks_then_expires(aws, trip, settings):
    t, _ = trip
    now = utcnow()
    assert aws.alerts.reserve(t["trip_id"], uid(), ALERT_DELAY, now).outcome == OUTCOME_RESERVED
    assert aws.alerts.reserve(t["trip_id"], uid(), ALERT_DELAY, now + timedelta(seconds=10)).outcome == OUTCOME_IN_PROGRESS
    assert aws.alerts.reserve(t["trip_id"], uid(), ALERT_DELAY, now + timedelta(seconds=300)).outcome == OUTCOME_RESERVED


def test_authorization_requires_consent_active_trip_and_contact(aws, trip):
    t, _ = trip
    assert authorize_alert(t, ALERT_DELAY) is None
    assert authorize_alert(None, ALERT_DELAY) == "trip_not_found"
    assert authorize_alert({**t, "consent_family_alerts": False}, ALERT_DELAY) == "no_consent_for_family_alerts"
    assert authorize_alert({**t, "trip_status": "ended"}, ALERT_DELAY) == "trip_not_active"
    assert authorize_alert({**t, "consent_location_monitoring": False}, "deadman") == "no_consent_for_location_monitoring"
    r = send_alert(trips_repo=aws.trips, alerts=aws.alerts, notifier=aws.notifier, trip_id="missing", event_id=uid(),
                   alert_type=ALERT_DELAY, subject="s", body="b")
    assert r["status"] == "rejected"


def test_sns_subscription_filter_is_per_contact_so_second_trip_still_delivers(aws, trip):
    """Regression: a per-TRIP filter would conflict with an existing subscription and drop later trips' alerts."""
    import json
    from unittest.mock import MagicMock
    from app.notifications.sns import SnsNotifier, contact_key
    t, _ = trip
    fake = MagicMock()
    n = SnsNotifier(fake)
    n.subscribe_contact("trip-A", "Family@Example.com")
    n.subscribe_contact("trip-B", "family@example.com")
    a, b = fake.subscribe.call_args_list
    assert a.kwargs["Attributes"] == b.kwargs["Attributes"]            # identical => idempotent re-subscribe
    assert json.loads(a.kwargs["Attributes"]["FilterPolicy"]) == {"contact_key": [contact_key("family@example.com")]}
    # the alert is published with the matching attribute
    captured = {}
    aws.notifier.publish = lambda subj, body, attrs=None: (captured.update(attrs or {}), "mid")[1]
    r = send_alert(trips_repo=aws.trips, alerts=aws.alerts, notifier=aws.notifier, trip_id=t["trip_id"], event_id=uid(),
                   alert_type=ALERT_DELAY, subject="s", body="b")
    assert r["status"] == "sent" and captured["contact_key"] == contact_key("family@example.com")
