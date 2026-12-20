import httpx
import pytest

from app.models import CrowdReport, DataMode, RequestedMode, Verification
from app.services import cache
from app.services.places import fetch_nearby_stops, normalize_place, normalize_places
from app.services.simulation import simulated_stops, simulated_stop_reports
from app.services.verification import evaluate_report, rank_recommendations, verify_stop
from conftest import iso_ago

PLACES = {"places": [
    {"id": "p1", "displayName": {"text": "HP Petrol Pump"}, "location": {"latitude": 16.31, "longitude": 80.44},
     "businessStatus": "OPERATIONAL", "currentOpeningHours": {"openNow": True, "weekdayDescriptions": ["Mon: 24h"]},
     "primaryType": "gas_station", "types": ["gas_station"], "formattedAddress": "NH16"},
    {"id": "p2", "displayName": {"text": "Dhaba"}, "location": {"latitude": 16.40, "longitude": 80.50},
     "businessStatus": "CLOSED_TEMPORARILY", "primaryType": "restaurant"},
    {"displayName": {"text": "No id"}, "location": {"latitude": 1, "longitude": 1}},
    {"id": "bad", "displayName": {"text": "Bad coords"}, "location": {"latitude": 999, "longitude": 1}},
]}


def _client(h):
    return httpx.Client(transport=httpx.MockTransport(h))


def test_places_normalization_skips_invalid_and_sorts():
    stops = normalize_places(PLACES, 16.3067, 80.4365, "t")
    assert [s.stop_id for s in stops] == ["p1", "p2"]
    assert stops[0].category == "petrol_pump" and stops[0].open_now is True
    assert stops[0].meta.mode == DataMode.LIVE and stops[0].meta.limitations


def test_places_not_configured_is_unavailable(settings):
    from app import config
    config.set_settings(config.Settings(google_places_api_key=""))
    r = fetch_nearby_stops(16.3, 80.4)
    assert r.available is False and r.meta.mode == DataMode.UNAVAILABLE and "not configured" in r.meta.error


def test_places_http_error_never_simulated(settings):
    cache.cache_clear()
    r = fetch_nearby_stops(16.3, 80.4, client=_client(lambda req: httpx.Response(403)))
    assert r.available is False and r.stops == [] and r.meta.mode == DataMode.UNAVAILABLE


def test_places_live_sends_secret_only_in_header(settings):
    seen = {}

    def h(req):
        seen["url"] = str(req.url)
        seen["key"] = req.headers.get("x-goog-api-key")
        return httpx.Response(200, json=PLACES)

    r = fetch_nearby_stops(16.3067, 80.4365, client=_client(h))
    assert r.meta.mode == DataMode.LIVE and seen["key"] == "test-key" and "test-key" not in seen["url"]


def test_places_cached_on_failure(settings):
    cache.cache_clear()
    fetch_nearby_stops(16.3067, 80.4365, client=_client(lambda r: httpx.Response(200, json=PLACES)))
    r = fetch_nearby_stops(16.3067, 80.4365, client=_client(lambda r: httpx.Response(500)))
    assert r.meta.mode == DataMode.CACHED and len(r.stops) == 2


# ------------------------------ report freshness -----------------------------

def _rep(minutes=None, ts="__auto__", status="open", source="traveler_app"):
    return CrowdReport(report_id="r-12345678", report_type="stop", stop_id="p1", source=source,
                       reported_status=status, reported_at=iso_ago(minutes) if ts == "__auto__" else ts)


def test_stale_rejected_after_60_minutes(settings):
    r = evaluate_report(_rep(61))
    assert r.status == "rejected" and r.rejection_reason.startswith("stale_report") and r.verification_status == "stale"


def test_fresh_just_inside_window_accepted(settings):
    assert evaluate_report(_rep(59)).status == "accepted"


def test_missing_timestamp_rejected(settings):
    for ts in (None, "", "not-a-date"):
        r = evaluate_report(_rep(ts=ts))
        assert r.status == "rejected" and r.rejection_reason == "missing_or_invalid_timestamp"


def test_future_timestamp_rejected(settings):
    r = evaluate_report(_rep(-30))
    assert r.status == "rejected" and r.rejection_reason == "timestamp_in_future"


def test_unknown_source_rejected(settings):
    assert evaluate_report(_rep(5, source="random_twitter")).rejection_reason.startswith("unrecognised_source")


def test_open_report_conflicting_with_permanently_closed(settings):
    r = evaluate_report(_rep(5), business_status="CLOSED_PERMANENTLY")
    assert r.status == "rejected" and "conflicts_with_provider" in r.rejection_reason


def _stop(**kw):
    s = normalize_place(PLACES["places"][0], 16.3067, 80.4365, "t")
    return s.model_copy(update=kw)


def test_verification_levels(settings):
    assert verify_stop(_stop(), [_rep(10)]).verification == Verification.TRAVELER_CONFIRMED
    assert verify_stop(_stop(), []).verification == Verification.PROVIDER_OPEN
    assert verify_stop(_stop(open_now=None), []).verification == Verification.PROVIDER_OPERATIONAL
    assert verify_stop(_stop(open_now=None, business_status=None), []).verification == Verification.UNKNOWN
    assert verify_stop(_stop(open_now=None, business_status=None), [_rep(120)]).verification == Verification.STALE
    assert verify_stop(_stop(business_status="CLOSED_TEMPORARILY"), [_rep(5)]).verification == Verification.CLOSED
    assert verify_stop(_stop(), [_rep(5, status="closed")]).verification == Verification.CLOSED


def test_stale_report_does_not_beat_provider_but_is_listed_as_rejected(settings):
    v = verify_stop(_stop(), [_rep(120)])
    assert v.verification == Verification.PROVIDER_OPEN and len(v.rejected_reports) == 1


def test_simulated_scenario_demonstrates_each_case(settings):
    stops = simulated_stops(16.3067, 80.4365).stops
    reports = simulated_stop_reports()
    got = {s.stop_id: verify_stop(s, reports.get(s.stop_id, [])) for s in stops}
    assert got["sim-bp-001"].verification == Verification.TRAVELER_CONFIRMED
    assert got["sim-lodge-003"].verification == Verification.STALE and got["sim-lodge-003"].rejected_reports
    assert got["sim-fuel-004"].verification == Verification.CLOSED
    rec = rank_recommendations(list(got.values()))
    assert rec[0].stop_id == "sim-bp-001" and all(r.verification not in (Verification.CLOSED, Verification.STALE) for r in rec)
