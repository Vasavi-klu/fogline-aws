"""The four Strands tools. Each is a thin wrapper over deterministic services and records a real trace event.

Tool bodies are plain functions (`impl_*`) so they can be unit-tested without an LLM; `build_tools`
wraps them with strands' @tool decorator and binds the request context."""
from __future__ import annotations

from typing import Any, Optional

from strands import tool

from ..config import get_settings
from ..models import DataMode, RequestedMode
from ..notifications.alerts import ALERT_DELAY, build_delay_message, send_alert
from ..segments import get_segment
from ..services.places import fetch_nearby_stops
from ..services.verification import rank_recommendations, verify_stop
from ..services.weather import fetch_visibility
from ..services.simulation import simulated_stop_reports
from ..utils import haversine_m, iso, parse_ts, utcnow, valid_coords
from .context import ToolContext

MAX_ARG_DRIFT_M = 50_000


# ------------------------------- implementations -----------------------------

def impl_get_visibility(ctx: ToolContext, segment_id: str) -> dict[str, Any]:
    if ctx.cancelled:
        return {"available": False, "error": "cancelled"}
    ev, t0 = ctx.begin("get_visibility", {"segment_id": segment_id})
    try:
        seg = get_segment(segment_id)
        if seg is None or segment_id != ctx.segment_id:
            # the model may only query the traveler's own segment: override and record it
            ev.decisions.append(f"segment_id '{segment_id}' overridden with traveler segment '{ctx.segment_id}'")
        res = fetch_visibility(ctx.segment_id, ctx.latitude, ctx.longitude, ctx.data_mode)
        ctx.visibility = res
        if res.available:
            ctx.end(ev, t0, "ok", f"{res.visibility_m} m, {res.severity.value}, mode={res.meta.mode.value}")
        else:
            ctx.end(ev, t0, "error", "visibility unavailable", res.meta.error)
        return {
            "available": res.available, "visibility_m": res.visibility_m, "severity": res.severity.value,
            "conditions": res.conditions, "temperature_c": res.temperature_c,
            "relative_humidity_pct": res.relative_humidity_pct, "source": res.meta.source,
            "data_mode": res.meta.mode.value, "fetched_at": res.meta.fetched_at,
            "limitations": res.meta.limitations, "error": res.meta.error,
        }
    except Exception as exc:  # tool errors must reach the model and the trace, never crash the run
        ctx.end(ev, t0, "error", None, f"{type(exc).__name__}: {exc}")
        return {"available": False, "error": f"{type(exc).__name__}"}


def impl_get_nearby_stops(ctx: ToolContext, latitude: float, longitude: float) -> dict[str, Any]:
    if ctx.cancelled:
        return {"available": False, "error": "cancelled", "stops": []}
    ev, t0 = ctx.begin("get_nearby_stops", {"latitude": latitude, "longitude": longitude})
    try:
        lat, lon = latitude, longitude
        if not valid_coords(lat, lon) or haversine_m(lat, lon, ctx.latitude, ctx.longitude) > MAX_ARG_DRIFT_M:
            ev.decisions.append("tool arguments invalid or too far from traveler; using traveler GPS position")
            lat, lon = ctx.latitude, ctx.longitude
        res = fetch_nearby_stops(lat, lon, mode=ctx.data_mode)
        ctx.stops_meta = res.meta
        if not res.available:
            ctx.end(ev, t0, "error", "stops unavailable", res.meta.error)
            return {"available": False, "error": res.meta.error, "stops": []}
        # attach crowd reports and compute deterministic verification for every stop
        if res.meta.mode == DataMode.SIMULATED:
            sim = simulated_stop_reports()
            reports_for = lambda sid: sim.get(sid, [])
        else:
            repo = ctx.services.reports
            reports_for = lambda sid: _safe_reports(repo, sid)
        ctx.stops = [verify_stop(st, reports_for(st.stop_id)) for st in res.stops[:12]]
        ctx.verified = {s.stop_id: s for s in ctx.stops}
        rejected = sum(len(s.rejected_reports) for s in ctx.stops)
        ctx.end(ev, t0, "ok", f"{len(ctx.stops)} stops, {rejected} crowd report(s) rejected, mode={res.meta.mode.value}")
        for s in ctx.stops:
            for r in s.rejected_reports:
                ev.decisions.append(f"REJECTED report {r.report_id[:8]} for '{s.name}': {r.rejection_reason}")
        return {"available": True, "data_mode": res.meta.mode.value, "stops": [_stop_brief(s) for s in ctx.stops[:8]]}
    except Exception as exc:
        ctx.end(ev, t0, "error", None, f"{type(exc).__name__}: {exc}")
        return {"available": False, "error": type(exc).__name__, "stops": []}


def _safe_reports(repo, stop_id: str):
    try:
        return repo.stop_reports(stop_id)
    except Exception:
        return []


def _stop_brief(s) -> dict[str, Any]:
    return {"stop_id": s.stop_id, "name": s.name, "category": s.category, "distance_m": s.distance_m,
            "verification": s.verification.value, "business_status": s.business_status, "open_now": s.open_now}


def impl_verify_stop_freshness(ctx: ToolContext, stop_id: str) -> dict[str, Any]:
    if ctx.cancelled:
        return {"error": "cancelled"}
    ev, t0 = ctx.begin("verify_stop_freshness", {"stop_id": stop_id})
    try:
        stop = ctx.verified.get(stop_id)
        if stop is None:
            ctx.end(ev, t0, "error", "unknown stop_id (call get_nearby_stops first)", "stop_not_found")
            return {"error": "stop_not_found", "hint": "use a stop_id returned by get_nearby_stops"}
        for r in stop.accepted_reports:
            ev.decisions.append(f"ACCEPTED report {r.report_id[:8]} ({r.reported_status}) at {r.reported_at}")
        for r in stop.rejected_reports:
            ev.decisions.append(f"REJECTED report {r.report_id[:8]}: {r.rejection_reason}")
        status = "rejected" if stop.rejected_reports and not stop.accepted_reports else "ok"
        ctx.end(ev, t0, status, f"{stop.name}: {stop.verification.value} "
                f"({len(stop.accepted_reports)} accepted / {len(stop.rejected_reports)} rejected)")
        return {"stop_id": stop_id, "name": stop.name, "verification": stop.verification.value,
                "confidence": stop.meta.confidence, "reasons": stop.verification_reasons,
                "accepted_reports": len(stop.accepted_reports), "rejected_reports": len(stop.rejected_reports),
                "freshness_threshold_minutes": get_settings().report_freshness_minutes,
                "limitations": stop.meta.limitations}
    except Exception as exc:
        ctx.end(ev, t0, "error", None, f"{type(exc).__name__}: {exc}")
        return {"error": type(exc).__name__}


def impl_send_family_alert(ctx: ToolContext, stop_id: Optional[str] = None) -> dict[str, Any]:
    if ctx.cancelled:
        return {"status": "rejected", "reason": "cancelled", "sent": False}
    ev, t0 = ctx.begin("send_debounced_family_alert", {"stop_id": stop_id})
    try:
        if not ctx.allow_family_alert:
            ev.decisions.append("blocked: traveler did not authorize a family alert for this request")
            ctx.end(ev, t0, "rejected", "not authorized by traveler")
            result = {"status": "rejected", "reason": "traveler_did_not_authorize_alert", "sent": False}
        elif not ctx.trip_id:
            ev.decisions.append("blocked: no active trip with family contact")
            ctx.end(ev, t0, "rejected", "no trip")
            result = {"status": "rejected", "reason": "no_active_trip", "sent": False}
        else:
            svc = ctx.services
            trip = svc.trips.get_trip(ctx.trip_id)
            stop = ctx.verified.get(stop_id) if stop_id else None
            if stop is not None and stop.verification.value in ("closed", "stale", "unknown"):
                ev.decisions.append(f"stop '{stop.name}' is {stop.verification.value}; not named in alert")
                stop = None
            if stop is None:  # fall back to the best deterministic recommendation (or none)
                recs = rank_recommendations(ctx.stops, 1)
                stop = recs[0] if recs else None
            vis = ctx.visibility.visibility_m if ctx.visibility and ctx.visibility.available else None
            traveler = (trip or {}).get("traveler_name", "The traveler")
            mode = (trip or {}).get("mode", "live")
            subject, body = build_delay_message(traveler, ctx.segment_name, vis, stop.name if stop else None,
                                                utcnow(), mode)
            # alert event id derives from the request event id => retries are idempotent
            result = send_alert(trips_repo=svc.trips, alerts=svc.alerts, notifier=svc.notifier,
                                trip_id=ctx.trip_id, event_id=ctx.event_id, alert_type=ALERT_DELAY,
                                subject=subject, body=body, trip=trip)
            st = result["status"]
            ctx.end(ev, t0, "ok" if st in ("sent", "duplicate") and result.get("sent") else
                    ("error" if st == "failed" else "rejected"), f"alert {st}", result.get("reason"))
            ev.decisions.append(f"alert outcome: {st}" + (f" ({result.get('reason')})" if result.get("reason") else ""))
        ctx.alert_result = result
        return result
    except Exception as exc:
        ctx.end(ev, t0, "error", None, f"{type(exc).__name__}: {exc}")
        ctx.alert_result = {"status": "failed", "reason": type(exc).__name__, "sent": False}
        return ctx.alert_result


# ------------------------------- Strands wrappers ----------------------------

def build_tools(ctx: ToolContext) -> list:
    @tool
    def get_visibility(segment_id: str) -> dict:
        """Get current visibility (metres), fog severity and weather for a highway segment.

        Args:
            segment_id: NH-16 segment id of the traveler, for example NH16-GNT.
        """
        return impl_get_visibility(ctx, segment_id)

    @tool
    def get_nearby_stops(latitude: float, longitude: float) -> dict:
        """Find nearby petrol pumps, restaurants and shelters with a deterministic verification level.

        Args:
            latitude: Traveler latitude in decimal degrees.
            longitude: Traveler longitude in decimal degrees.
        """
        return impl_get_nearby_stops(ctx, latitude, longitude)

    @tool
    def verify_stop_freshness(stop_id: str) -> dict:
        """Check crowd reports for one stop. Reports older than 60 minutes are rejected by code.

        Args:
            stop_id: A stop_id returned by get_nearby_stops.
        """
        return impl_verify_stop_freshness(ctx, stop_id)

    @tool
    def send_debounced_family_alert(stop_id: str = "") -> dict:
        """Notify the traveler's family once (30-minute cooldown, duplicate-safe). Only call this when the
        traveler asked to inform family. Authorization and message text are enforced by the system.

        Args:
            stop_id: Optional stop_id of the recommended stop to mention.
        """
        return impl_send_family_alert(ctx, stop_id or None)

    return [get_visibility, get_nearby_stops, verify_stop_freshness, send_debounced_family_alert]
