from __future__ import annotations

import hmac
import logging
from datetime import datetime, timezone
from typing import Any, Optional

from botocore.exceptions import ClientError
from fastapi import APIRouter, Header, Query

from ..agent.runner import run_assist
from ..config import get_settings
from ..container import get_services
from ..database.trips import TripNotActive
from ..deadman.checker import check_trip
from ..models import (AssistRequest, HeartbeatRequest, RequestedMode, ReportRequest, TripStartRequest, Verification)
from ..notifications.sns import NotificationError
from ..segments import NH16_SEGMENTS, get_segment, match_segment
from ..services.places import fetch_nearby_stops
from ..services.simulation import simulated_stop_reports
from ..services.verification import rank_recommendations, verify_stop
from ..services.weather import fetch_visibility
from ..utils import iso, utcnow
from .errors import ApiError

log = logging.getLogger("fogline.api")
router = APIRouter()


def _trip_or_error(trip_id: str, token: Optional[str]) -> dict[str, Any]:
    svc = get_services()
    trip = svc.trips.get_trip(trip_id)
    # identical response for unknown trip and wrong token: do not reveal which trip ids exist
    if not trip or not svc.trips.token_matches(trip, token):
        raise ApiError(401, "unauthorized", "Missing or invalid trip token")
    return trip


@router.get("/health")
def health():
    s = get_settings()
    return {"status": "ok", "service": "fogline", "time": iso(utcnow()), "env": s.app_env,
            "capabilities": {"places_configured": bool(s.google_places_api_key),
                             "sns_configured": bool(s.sns_topic_arn), "agent_enabled": s.agent_enabled,
                             "bedrock_model_id": s.bedrock_model_id}}


@router.get("/api/segments")
def segments():
    return {"route": "NH-16 (Visakhapatnam to Nellore), approximate demonstration waypoints",
            "segments": [s.__dict__ for s in NH16_SEGMENTS]}


@router.get("/api/weather")
def weather(latitude: float = Query(ge=-90, le=90), longitude: float = Query(ge=-180, le=180),
            segment_id: Optional[str] = Query(default=None, max_length=64),
            mode: RequestedMode = RequestedMode.AUTO):
    seg = get_segment(segment_id) if segment_id else None
    if not seg:
        seg, _ = match_segment(latitude, longitude)
    sid = seg.segment_id if seg else "OFF-CORRIDOR"
    return fetch_visibility(sid, latitude, longitude, mode).model_dump(mode="json")


@router.get("/api/stops")
def stops(latitude: float = Query(ge=-90, le=90), longitude: float = Query(ge=-180, le=180),
          mode: RequestedMode = RequestedMode.AUTO, radius_m: int = Query(default=15000, ge=500, le=50000)):
    res = fetch_nearby_stops(latitude, longitude, radius_m, mode)
    if not res.available:
        return {**res.model_dump(mode="json"), "recommendations": []}
    svc = get_services()
    sim = simulated_stop_reports() if res.meta.mode.value == "simulated" else None
    verified = []
    for st in res.stops[:15]:
        reports = sim.get(st.stop_id, []) if sim is not None else _reports(svc, st.stop_id)
        verified.append(verify_stop(st, reports))
    res.stops = verified
    out = res.model_dump(mode="json")
    out["recommendations"] = [r.stop_id for r in rank_recommendations(verified, 3)]
    out["freshness_threshold_minutes"] = get_settings().report_freshness_minutes
    return out


def _reports(svc, stop_id: str):
    try:
        return svc.reports.stop_reports(stop_id)
    except ClientError:
        log.warning("report lookup failed")
        return []


@router.post("/api/report", status_code=201)
def report(req: ReportRequest):
    svc = get_services()
    item, created = svc.reports.save_report(req)
    body = {"report_id": item["report_id"], "status": item["status"], "verification_status": item["verification_status"],
            "rejection_reason": item.get("rejection_reason"), "duplicate": not created, "mode": item.get("mode"),
            "received_at": item.get("received_at")}
    if not created:
        # retry of a known event id: return the stored result, 200 rather than 201
        from fastapi.responses import JSONResponse
        return JSONResponse(status_code=200, content=body)
    return body


@router.post("/api/trips", status_code=201)
def start_trip(req: TripStartRequest):
    if not (req.consent_family_alerts or req.consent_location_monitoring):
        raise ApiError(400, "consent_required", "Trip needs consent for family alerts and/or location monitoring")
    svc = get_services()
    item, token = svc.trips.create_trip(req)
    subscription = "not_attempted"
    if req.consent_family_alerts and get_settings().sns_topic_arn:
        try:
            subscription = svc.notifier.subscribe_contact(item["trip_id"], req.contact_email)
        except NotificationError as e:
            subscription = f"failed: {e}"
    elif req.consent_family_alerts:
        subscription = "sns_not_configured"
    s = get_settings()
    return {"trip": svc.trips.public_view(item), "trip_token": token,
            "contact_subscription": subscription,
            "note": "Keep trip_token private; it is shown once. The family contact must confirm the SNS email "
                    "subscription before any alert is delivered.",
            "heartbeat_interval_s": s.heartbeat_interval_s, "heartbeat_expiry_s": s.heartbeat_expiry_s}


@router.post("/api/trips/{trip_id}/end")
def end_trip(trip_id: str, x_trip_token: Optional[str] = Header(default=None)):
    _trip_or_error(trip_id, x_trip_token)
    get_services().trips.end_trip(trip_id)
    return {"trip_id": trip_id, "trip_status": "ended", "deadman_status": "off"}


@router.get("/api/trips/{trip_id}")
def get_trip(trip_id: str, x_trip_token: Optional[str] = Header(default=None)):
    trip = _trip_or_error(trip_id, x_trip_token)
    svc = get_services()
    view = svc.trips.public_view(trip)
    state = svc.alerts.get_state(trip_id, "family_delay")
    dm = svc.alerts.get_state(trip_id, "deadman")
    view["alerts"] = {"family_delay": _alert_view(state), "deadman": _alert_view(dm)}
    s = get_settings()
    view["heartbeat_expiry_s"] = s.heartbeat_expiry_s
    view["alert_cooldown_minutes"] = s.alert_cooldown_minutes
    return view


def _alert_view(st: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    if not st:
        return None
    cd = int(st.get("cooldown_until") or 0)
    from datetime import datetime, timezone
    return {"status": st.get("status"), "sent_at": st.get("sent_at"),
            "cooldown_until": iso(datetime.fromtimestamp(cd, tz=timezone.utc)) if cd > 0 else None}


@router.post("/api/heartbeat")
def heartbeat(req: HeartbeatRequest, x_trip_token: Optional[str] = Header(default=None)):
    _trip_or_error(req.trip_id, x_trip_token)
    svc = get_services()
    try:
        item = svc.trips.record_heartbeat(req)
    except TripNotActive:
        raise ApiError(409, "trip_not_active", "Trip has ended")
    s = get_settings()
    return {"trip_id": req.trip_id, "received_at": item["last_heartbeat"], "deadman_status": item.get("deadman_status"),
            "next_heartbeat_in_s": s.heartbeat_interval_s, "expires_after_s": s.heartbeat_expiry_s}


@router.post("/api/assist")
def assist(req: AssistRequest, x_trip_token: Optional[str] = Header(default=None)):
    svc = get_services()
    if req.trip_id:
        _trip_or_error(req.trip_id, x_trip_token)   # alerts are bound to an authenticated trip
    elif req.allow_family_alert:
        raise ApiError(400, "trip_required", "Start a trip with family consent before allowing family alerts")
    return run_assist(req, svc)


@router.post("/api/deadman-test")
def deadman_test(body: dict, x_trip_token: Optional[str] = Header(default=None),
                 x_admin_key: Optional[str] = Header(default=None)):
    """Test hook: back-dates the heartbeat so the checker treats it as expired, then optionally runs the
    check immediately instead of waiting for the next EventBridge tick. Disabled unless ENABLE_DEADMAN_TEST."""
    s = get_settings()
    if not s.enable_deadman_test:
        raise ApiError(404, "not_found", "Not found")
    trip_id = str(body.get("trip_id", ""))[:64]
    admin_ok = bool(s.admin_key) and bool(x_admin_key) and hmac.compare_digest(x_admin_key, s.admin_key)
    if admin_ok:
        if not get_services().trips.get_trip(trip_id):
            raise ApiError(404, "not_found", "Trip not found")
    else:
        _trip_or_error(trip_id, x_trip_token)
    svc = get_services()
    back = int(utcnow().timestamp()) - s.heartbeat_expiry_s - 5
    svc.trips.table.update_item(
        Key={"trip_id": trip_id}, UpdateExpression="SET last_heartbeat_epoch = :e, last_heartbeat = :h",
        ConditionExpression="trip_status = :a", ExpressionAttributeValues={
            ":e": back, ":h": iso(datetime.fromtimestamp(back, tz=timezone.utc)), ":a": "active"})
    result: dict[str, Any] = {"trip_id": trip_id, "heartbeat_backdated_to_epoch": back,
                              "note": "Heartbeat artificially expired for testing. The scheduled checker will "
                                      "pick it up within a minute."}
    if body.get("run_now"):
        result["check"] = check_trip(svc, trip_id)
    return result
