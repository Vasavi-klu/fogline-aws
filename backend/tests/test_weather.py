import httpx
import pytest

from app.models import DataMode, FogSeverity, RequestedMode
from app.services import cache
from app.services.weather import classify_visibility, fetch_visibility, normalize_open_meteo
from datetime import datetime, timezone, timedelta


def _payload(vis=120, units="m", code=45):
    base = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    times = [(base + timedelta(hours=i)).strftime("%Y-%m-%dT%H:%M") for i in range(0, 6)]
    return {
        "current": {"time": base.strftime("%Y-%m-%dT%H:%M"), "temperature_2m": 9.1, "relative_humidity_2m": 97,
                    "dew_point_2m": 8.7, "weather_code": code, "visibility": vis},
        "current_units": {"visibility": units},
        "hourly": {"time": times, "visibility": [vis, 150, 300, 700, 2000, 8000]},
        "hourly_units": {"visibility": units},
    }


@pytest.mark.parametrize("v,exp", [(0, FogSeverity.VERY_DENSE), (49, FogSeverity.VERY_DENSE), (50, FogSeverity.DENSE),
                                   (199, FogSeverity.DENSE), (200, FogSeverity.MODERATE), (499, FogSeverity.MODERATE),
                                   (500, FogSeverity.SHALLOW), (999, FogSeverity.SHALLOW), (1000, FogSeverity.CLEAR),
                                   (None, FogSeverity.UNKNOWN)])
def test_severity_bands(v, exp):
    assert classify_visibility(v) == exp


def test_normalize_metres_and_fog_flag():
    r = normalize_open_meteo(_payload(), "NH16-GNT", "Guntur", 16.3, 80.4, "2026-12-19T00:00:00Z")
    assert r.visibility_m == 120 and r.severity == FogSeverity.DENSE and r.fog_reported_by_model is True
    assert r.meta.mode == DataMode.LIVE and r.meta.source == "Open-Meteo"
    assert any("roadside measurement" in l for l in r.meta.limitations)
    assert r.hourly_visibility and r.hourly_visibility[0]["visibility_m"] == 120


def test_normalize_converts_km_to_metres():
    r = normalize_open_meteo(_payload(vis=0.25, units="km"), "S", "S", 1, 1, "t")
    assert r.visibility_m == 250 and r.severity == FogSeverity.MODERATE


def test_missing_visibility_is_unavailable_not_zero():
    r = normalize_open_meteo(_payload(vis=None), "S", "S", 1, 1, "t")
    assert r.available is False and r.visibility_m is None and r.severity == FogSeverity.UNKNOWN


def test_bad_payload_raises():
    with pytest.raises(ValueError):
        normalize_open_meteo({"oops": 1}, "S", "S", 1, 1, "t")


def _client(handler):
    return httpx.Client(transport=httpx.MockTransport(handler))


def test_live_then_cached_then_unavailable_never_simulated(settings):
    cache.cache_clear()
    ok = _client(lambda req: httpx.Response(200, json=_payload()))
    live = fetch_visibility("NH16-GNT", 16.3067, 80.4365, client=ok)
    assert live.meta.mode == DataMode.LIVE

    boom = _client(lambda req: httpx.Response(503))
    cached = fetch_visibility("NH16-GNT", 16.3067, 80.4365, client=boom)
    assert cached.meta.mode == DataMode.CACHED and cached.visibility_m == 120 and cached.meta.error

    cache.cache_clear()
    none = fetch_visibility("NH16-GNT", 16.3067, 80.4365, client=boom)
    assert none.meta.mode == DataMode.UNAVAILABLE and none.available is False
    assert none.visibility_m is None  # no silent simulated substitution


def test_simulated_only_when_requested(settings):
    r = fetch_visibility("NH16-GNT", 16.3, 80.4, mode=RequestedMode.SIMULATED)
    assert r.meta.mode == DataMode.SIMULATED and any("SIMULATED" in l for l in r.meta.limitations)
