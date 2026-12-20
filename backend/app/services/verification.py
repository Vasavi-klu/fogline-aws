"""Deterministic stop-verification and crowd-report arbitration.

This module is the single source of truth for freshness decisions. The LLM never overrides it,
and DynamoDB TTL is never consulted: every decision is made from explicit timestamps.
"""
from __future__ import annotations

from datetime import datetime
from typing import Iterable, Optional

from ..config import get_settings
from ..models import CrowdReport, Stop, Verification
from ..utils import parse_ts, utcnow

SOURCE_RELIABILITY = {"traveler_app": 0.6, "operator_verified": 0.9, "simulated_demo": 0.5}
CLOSED_STATUSES = {"CLOSED_PERMANENTLY", "CLOSED_TEMPORARILY"}
ELIGIBLE_FOR_RECOMMENDATION = (Verification.TRAVELER_CONFIRMED, Verification.PROVIDER_OPEN,
                               Verification.PROVIDER_OPERATIONAL)


def evaluate_report(report: CrowdReport, business_status: Optional[str] = None,
                    now: Optional[datetime] = None) -> CrowdReport:
    """Return a copy of the report with status accepted/rejected and a rejection reason.

    Rules, in order:
      1. missing / unparseable timestamp -> rejected
      2. timestamp too far in the future -> rejected
      3. older than the freshness threshold (default 60 min) -> rejected as stale
      4. unrecognised source -> rejected
      5. claims 'open' while the provider says CLOSED_PERMANENTLY -> rejected (conflict)
    """
    s = get_settings()
    now = now or utcnow()
    r = report.model_copy(deep=True)
    ts = parse_ts(r.reported_at)
    if ts is None:
        return _reject(r, "missing_or_invalid_timestamp", "unknown")
    age_s = (now - ts).total_seconds()
    if age_s < -s.report_max_future_skew_s:
        return _reject(r, "timestamp_in_future", "unknown")
    if age_s > s.report_freshness_minutes * 60:
        mins = int(age_s // 60)
        return _reject(r, f"stale_report_age_{mins}min_exceeds_{s.report_freshness_minutes}min", "stale")
    if r.source not in SOURCE_RELIABILITY:
        return _reject(r, f"unrecognised_source_{r.source[:24]}", "unknown")
    if r.reported_status == "open" and business_status == "CLOSED_PERMANENTLY":
        return _reject(r, "conflicts_with_provider_status_closed_permanently", "closed")
    r.status = "accepted"
    r.verification_status = "fresh"
    r.rejection_reason = None
    return r


def _reject(r: CrowdReport, reason: str, vstatus: str) -> CrowdReport:
    r.status = "rejected"
    r.rejection_reason = reason
    r.verification_status = vstatus
    return r


def verify_stop(stop: Stop, reports: Iterable[CrowdReport], now: Optional[datetime] = None) -> Stop:
    """Evaluate every report for the stop and derive its verification level (deterministic)."""
    now = now or utcnow()
    evaluated = [evaluate_report(r, stop.business_status, now) for r in reports if r.report_type == "stop"]
    accepted = [r for r in evaluated if r.status == "accepted"]
    rejected = [r for r in evaluated if r.status == "rejected"]
    accepted.sort(key=lambda r: parse_ts(r.reported_at) or now, reverse=True)

    reasons: list[str] = []
    level = Verification.UNKNOWN

    if stop.business_status in CLOSED_STATUSES:
        level = Verification.CLOSED
        reasons.append(f"Provider business status is {stop.business_status}.")
    elif accepted and accepted[0].reported_status == "closed":
        level = Verification.CLOSED
        reasons.append("Most recent fresh traveler report says closed.")
    elif accepted and accepted[0].reported_status == "open":
        level = Verification.TRAVELER_CONFIRMED
        reasons.append("Fresh traveler report (within freshness window) says open.")
    elif stop.open_now is True:
        level = Verification.PROVIDER_OPEN
        reasons.append("Provider reports the place as open now. Not independently confirmed.")
    elif stop.open_now is False:
        level = Verification.CLOSED
        reasons.append("Provider reports the place as closed right now.")
    elif stop.business_status == "OPERATIONAL":
        level = Verification.PROVIDER_OPERATIONAL
        reasons.append("Provider lists the business as operational but gives no current opening hours.")
    elif rejected and any(r.verification_status == "stale" for r in rejected):
        level = Verification.STALE
        reasons.append("Only stale traveler reports exist and the provider gives no current status.")
    else:
        reasons.append("No usable provider or traveler evidence.")

    for r in rejected:
        reasons.append(f"Rejected report {r.report_id[:8]}: {r.rejection_reason}.")

    out = stop.model_copy(deep=True)
    out.verification = level
    out.verification_reasons = reasons
    out.accepted_reports = accepted
    out.rejected_reports = rejected
    out.meta.verification_status = level.value
    if level == Verification.TRAVELER_CONFIRMED:
        out.meta.confidence = "high" if stop.business_status != "CLOSED_TEMPORARILY" else "medium"
    elif level in (Verification.PROVIDER_OPEN, Verification.PROVIDER_OPERATIONAL):
        out.meta.confidence = "medium"
    elif level == Verification.CLOSED:
        out.meta.confidence = "medium"
    else:
        out.meta.confidence = "low"
    return out


def rank_recommendations(stops: list[Stop], limit: int = 3) -> list[Stop]:
    """Deterministic ranking: stronger verification first, then nearest. Closed/stale/unknown excluded."""
    order = {v: i for i, v in enumerate(ELIGIBLE_FOR_RECOMMENDATION)}
    eligible = [s for s in stops if s.verification in order]
    eligible.sort(key=lambda s: (order[s.verification], s.distance_m))
    return eligible[:limit]
