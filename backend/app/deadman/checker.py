"""Cloud-side Dead-Man's Switch checker (invoked by EventBridge every minute).

A lost heartbeat only means the app stopped reporting. The message never claims an accident."""
from __future__ import annotations

import logging
from datetime import datetime
from typing import Any, Optional

from ..config import get_settings
from ..models import RequestedMode
from ..notifications.alerts import ALERT_DEADMAN, build_deadman_message, send_alert
from ..segments import get_segment, match_segment
from ..services.weather import fetch_visibility
from ..utils import iso, parse_ts, utcnow

log = logging.getLogger("fogline.deadman")
RISKY_SEVERITIES = {"moderate", "dense", "very_dense"}


def assess_fog_risk(trip: dict[str, Any]) -> tuple[str, str]:
    """Return (risk, description). risk in {clear, risky, unknown}. Uses live weather at the last
    verified location; falls back to the traveler's last reported fog_risk."""
    lat, lon = trip.get("last_latitude"), trip.get("last_longitude")
    seg = get_segment(trip.get("segment_id") or "")
    if seg is None and lat is not None and lon is not None:
        seg, _ = match_segment(float(lat), float(lon))
    seg_id = seg.segment_id if seg else "OFF-CORRIDOR"
    mode = RequestedMode.SIMULATED if trip.get("mode") == "simulated" else RequestedMode.AUTO
    vis = fetch_visibility(seg_id, float(lat), float(lon), mode)
    reported = trip.get("fog_risk", "unknown")
    if vis.available and vis.visibility_m is not None:
        label = f"{vis.visibility_m} m estimated visibility ({vis.severity.value}, {vis.meta.mode.value} data)"
        if vis.severity.value in RISKY_SEVERITIES or reported in ("elevated", "high"):
            return "risky", label
        return "clear", label
    if reported in ("elevated", "high"):
        return "risky", f"weather unavailable; traveler's app last reported fog risk '{reported}'"
    return "unknown", "fog conditions could not be verified"


def check_trip(svc, trip_id: str, now: Optional[datetime] = None) -> dict[str, Any]:
    s = get_settings()
    now = now or utcnow()
    trip = svc.trips.get_trip(trip_id)  # consistent read: the GSI is eventually consistent
    if not trip:
        return {"trip_id": trip_id, "action": "skip", "reason": "trip_not_found"}
    if trip.get("trip_status") != "active":
        return {"trip_id": trip_id, "action": "skip", "reason": "trip_not_active"}
    if not trip.get("consent_location_monitoring") or trip.get("deadman_status") != "monitoring":
        return {"trip_id": trip_id, "action": "skip", "reason": "not_monitoring"}
    hb_epoch = int(trip.get("last_heartbeat_epoch", 0))
    if int(now.timestamp()) - hb_epoch < s.heartbeat_expiry_s:
        return {"trip_id": trip_id, "action": "skip", "reason": "heartbeat_recovered"}

    risk, desc = assess_fog_risk(trip)
    if risk == "clear":
        svc.trips.set_deadman_status(trip_id, "expired_no_fog_risk", drop_monitor=True)
        return {"trip_id": trip_id, "action": "suppressed", "reason": "fog_risk_not_verified", "conditions": desc}

    lat, lon = float(trip["last_latitude"]), float(trip["last_longitude"])
    subject, body = build_deadman_message(
        trip.get("traveler_name", "The traveler"), lat, lon, parse_ts(trip.get("last_position_at")),
        parse_ts(trip.get("last_heartbeat")), desc, trip.get("mode", "live"))
    # Deterministic event id => overlapping checker runs for the same lapse dedupe at the DB level.
    event_id = f"deadman-{trip_id}-{hb_epoch}"
    result = send_alert(trips_repo=svc.trips, alerts=svc.alerts, notifier=svc.notifier, trip_id=trip_id,
                        event_id=event_id, alert_type=ALERT_DEADMAN, subject=subject, body=body, now=now, trip=trip)
    if result["status"] in ("sent", "duplicate") and result.get("sent"):
        svc.trips.set_deadman_status(trip_id, "alerted", drop_monitor=True)
    elif result["status"] == "suppressed_cooldown":
        svc.trips.set_deadman_status(trip_id, "alerted", drop_monitor=True)
    return {"trip_id": trip_id, "action": "alert", "alert": result, "conditions": desc}


def run_check(svc, now: Optional[datetime] = None) -> dict[str, Any]:
    s = get_settings()
    now = now or utcnow()
    threshold = int(now.timestamp()) - s.heartbeat_expiry_s
    candidates = svc.trips.expired_heartbeats(threshold)
    results = []
    for t in candidates:
        try:
            results.append(check_trip(svc, t["trip_id"], now))
        except Exception:  # one bad trip must not block the others
            log.exception("deadman check failed for a trip")
            results.append({"trip_id": t["trip_id"], "action": "error"})
    summary = {"checked_at": iso(now), "candidates": len(candidates), "results": results}
    log.info("deadman run: %s candidates, %s alerts", len(candidates),
             sum(1 for r in results if r.get("action") == "alert"))
    return summary
