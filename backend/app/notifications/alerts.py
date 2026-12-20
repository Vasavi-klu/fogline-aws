"""Debounced, idempotent, authorized family alerts. Deterministic code only: the LLM cannot
change who is notified, what the message says, or whether the cooldown applies."""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from ..config import get_settings
from ..database.alerts import (AlertRepo, OUTCOME_COOLDOWN, OUTCOME_DUPLICATE, OUTCOME_IN_PROGRESS,
                               OUTCOME_RESERVED)
from ..utils import iso, parse_ts, utcnow
from .sns import NotificationError, SnsNotifier, contact_key

log = logging.getLogger("fogline.alerts")
IST = timezone(timedelta(hours=5, minutes=30))

ALERT_DELAY = "family_delay"
ALERT_DEADMAN = "deadman"


def authorize_alert(trip: Optional[dict[str, Any]], alert_type: str) -> Optional[str]:
    """Return a refusal reason, or None if the alert is authorized."""
    if not trip:
        return "trip_not_found"
    if trip.get("trip_status") != "active":
        return "trip_not_active"
    if not trip.get("consent_family_alerts"):
        return "no_consent_for_family_alerts"
    if alert_type == ALERT_DEADMAN and not trip.get("consent_location_monitoring"):
        return "no_consent_for_location_monitoring"
    if not (trip.get("contact") or {}).get("email"):
        return "no_contact_configured"
    return None


def fmt_time(dt: Optional[datetime]) -> str:
    if not dt:
        return "unknown time"
    return dt.astimezone(IST).strftime("%d %b %Y, %I:%M %p IST")


def build_delay_message(traveler: str, segment_name: Optional[str], visibility_m: Optional[int],
                        stop_name: Optional[str], now: datetime, mode: str = "live") -> tuple[str, str]:
    subject = f"FogLine: {traveler} is delayed by fog"
    vis = f"about {visibility_m} m (weather-model estimate)" if visibility_m is not None else "not available"
    lines = [
        f"{traveler} is travelling through fog and expects to be delayed.",
        f"Area: {segment_name or 'NH-16 corridor'}. Estimated visibility: {vis}.",
        f"Planned safe stop: {stop_name}." if stop_name else "A safe stop has not been confirmed yet.",
        f"Sent {fmt_time(now)}.",
        "This is an automatic update sent with the traveler's permission. No reply is needed; "
        "please avoid calling while they are driving.",
    ]
    if mode == "simulated":
        lines.insert(0, "[DEMO / SIMULATED - not a real event]")
    return subject, "\n".join(lines)


def build_deadman_message(traveler: str, lat: float, lon: float, last_position_at: Optional[datetime],
                          last_heartbeat: Optional[datetime], conditions: str, mode: str = "live") -> tuple[str, str]:
    subject = f"FogLine: lost contact with {traveler}"
    lines = [
        "We have temporarily lost contact with the traveler.",
        f"Traveler: {traveler}.",
        f"Last verified location: {lat:.5f}, {lon:.5f} at {fmt_time(last_position_at)}.",
        f"Map: https://www.google.com/maps?q={lat:.5f},{lon:.5f}",
        f"Last signal received: {fmt_time(last_heartbeat)}.",
        f"Conditions: {conditions}",
        "A lost signal does not mean something is wrong. Phones lose coverage or run out of battery in fog-prone "
        "areas. Please try calling in a few minutes.",
    ]
    if mode == "simulated":
        lines.insert(0, "[DEMO / SIMULATED - not a real event]")
    return subject, "\n".join(lines)


def send_alert(*, trips_repo, alerts: AlertRepo, notifier: SnsNotifier, trip_id: str, event_id: str,
               alert_type: str, subject: str, body: str, now: Optional[datetime] = None,
               trip: Optional[dict[str, Any]] = None) -> dict[str, Any]:
    """Authorize -> reserve atomically -> publish -> record. Returns a result dict (never raises for
    expected outcomes). Delivery is at-least-once to the SNS topic; external email/SMS exactly-once is NOT guaranteed."""
    now = now or utcnow()
    trip = trip if trip is not None else trips_repo.get_trip(trip_id)
    refusal = authorize_alert(trip, alert_type)
    if refusal:
        return {"status": "rejected", "reason": refusal, "sent": False}

    res = alerts.reserve(trip_id, event_id, alert_type, now)
    a = res.alert
    base = {"alert_id": a.get("alert_id"), "event_id": event_id, "alert_type": alert_type}

    if res.outcome == OUTCOME_DUPLICATE:
        return {**base, "status": "duplicate", "sent": a.get("status") == "sent", "existing_status": a.get("status"),
                "reason": "event_already_processed", "cooldown_until": _iso_epoch(a.get("cooldown_until"))}
    if res.outcome == OUTCOME_COOLDOWN:
        return {**base, "status": "suppressed_cooldown", "sent": False, "reason": "cooldown_active",
                "cooldown_until": _iso_epoch(a.get("cooldown_until"))}
    if res.outcome == OUTCOME_IN_PROGRESS:
        return {**base, "status": "in_progress", "sent": False, "reason": "another_alert_pending"}

    assert res.outcome == OUTCOME_RESERVED
    try:
        message_id = notifier.publish(subject, body, {"trip_id": trip_id, "alert_type": alert_type,
                                                      "contact_key": contact_key((trip.get("contact") or {}).get("email", ""))})
    except NotificationError as exc:
        alerts.mark_failed(trip_id, event_id, alert_type, str(exc), now)
        return {**base, "status": "failed", "sent": False, "reason": str(exc), "retry_safe": True}
    except Exception as exc:  # defensive: release reservation on any unexpected error
        alerts.mark_failed(trip_id, event_id, alert_type, type(exc).__name__, now)
        log.exception("unexpected error during alert publish")
        return {**base, "status": "failed", "sent": False, "reason": type(exc).__name__, "retry_safe": True}

    recorded = alerts.mark_sent(trip_id, event_id, alert_type, message_id, now)
    cooldown_until = now + timedelta(minutes=get_settings().alert_cooldown_minutes)
    return {**base, "status": "sent", "sent": True, "sns_message_id": message_id, "state_recorded": recorded,
            "cooldown_until": iso(cooldown_until)}


def _iso_epoch(v: Any) -> Optional[str]:
    try:
        v = int(v)
    except (TypeError, ValueError):
        return None
    if v <= 0:
        return None
    return iso(datetime.fromtimestamp(v, tz=timezone.utc))
