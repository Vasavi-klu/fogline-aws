"""Open-Meteo weather provider with normalization to metres and honest data-mode labelling."""
from __future__ import annotations

import logging
from typing import Any, Optional

import httpx

from ..config import get_settings
from ..models import DataMeta, DataMode, FogSeverity, RequestedMode, VisibilityResult
from ..segments import get_segment
from ..utils import iso, parse_ts, utcnow
from . import cache
from .simulation import simulated_visibility

log = logging.getLogger("fogline.weather")

WMO_TEXT = {
    0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
    45: "Fog", 48: "Depositing rime fog",
    51: "Light drizzle", 53: "Drizzle", 55: "Dense drizzle",
    61: "Light rain", 63: "Rain", 65: "Heavy rain",
    80: "Rain showers", 81: "Rain showers", 82: "Violent rain showers",
    95: "Thunderstorm",
}

WEATHER_LIMITATIONS = [
    "Visibility is a weather-model estimate for a grid cell, not a direct roadside measurement.",
    "Local fog banks along the highway can be much denser than the model value.",
]


def classify_visibility(visibility_m: Optional[float]) -> FogSeverity:
    """IMD-style fog bands: <50 very dense, 50-200 dense, 200-500 moderate, 500-1000 shallow."""
    if visibility_m is None:
        return FogSeverity.UNKNOWN
    if visibility_m < 50:
        return FogSeverity.VERY_DENSE
    if visibility_m < 200:
        return FogSeverity.DENSE
    if visibility_m < 500:
        return FogSeverity.MODERATE
    if visibility_m < 1000:
        return FogSeverity.SHALLOW
    return FogSeverity.CLEAR


def _num(v: Any) -> Optional[float]:
    if v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if f != f:  # NaN
        return None
    return f


def normalize_open_meteo(payload: dict, segment_id: str, segment_name: str, lat: float, lon: float,
                         fetched_at: str) -> VisibilityResult:
    """Normalize an Open-Meteo forecast payload. Raises ValueError on an unusable payload."""
    if not isinstance(payload, dict) or "current" not in payload:
        raise ValueError("Open-Meteo payload missing 'current'")
    cur = payload["current"]
    vis = _num(cur.get("visibility"))
    units = (payload.get("current_units") or {}).get("visibility", "m")
    if vis is not None and units == "km":
        vis *= 1000.0
    vis_m = int(round(vis)) if vis is not None else None
    code = cur.get("weather_code")
    code_i = int(code) if _num(code) is not None else None

    hourly: list[dict[str, Any]] = []
    h = payload.get("hourly") or {}
    times, hv = h.get("time") or [], h.get("visibility") or []
    h_units = (payload.get("hourly_units") or {}).get("visibility", "m")
    now = utcnow()
    for t, v in list(zip(times, hv))[:48]:
        vv = _num(v)
        if vv is None:
            continue
        if h_units == "km":
            vv *= 1000.0
        # Open-Meteo returns local times when timezone=auto; we request GMT so these are UTC.
        ts = parse_ts(t)
        if ts is None or ts < now.replace(minute=0, second=0, microsecond=0):
            continue
        hourly.append({"time": iso(ts), "visibility_m": int(round(vv)), "severity": classify_visibility(vv).value})
        if len(hourly) >= 12:
            break

    meta = DataMeta(
        source="Open-Meteo",
        mode=DataMode.LIVE,
        fetched_at=fetched_at,
        last_updated=iso(parse_ts(cur.get("time")) or utcnow()) if cur.get("time") else None,
        verification_status="model_estimate",
        confidence="medium" if vis_m is not None else "none",
        limitations=list(WEATHER_LIMITATIONS),
    )
    if vis_m is None:
        meta.limitations.append("Provider returned no visibility value for this location/time.")
    return VisibilityResult(
        segment_id=segment_id, segment_name=segment_name, latitude=lat, longitude=lon,
        available=vis_m is not None, visibility_m=vis_m, severity=classify_visibility(vis_m),
        temperature_c=_num(cur.get("temperature_2m")),
        relative_humidity_pct=_num(cur.get("relative_humidity_2m")),
        dew_point_c=_num(cur.get("dew_point_2m")),
        weather_code=code_i, conditions=WMO_TEXT.get(code_i) if code_i is not None else None,
        fog_reported_by_model=(code_i in (45, 48)) if code_i is not None else None,
        hourly_visibility=hourly, meta=meta,
    )


def _unavailable(segment_id: str, name: str, lat: float, lon: float, error: str) -> VisibilityResult:
    return VisibilityResult(
        segment_id=segment_id, segment_name=name, latitude=lat, longitude=lon, available=False,
        meta=DataMeta(source="Open-Meteo", mode=DataMode.UNAVAILABLE, fetched_at=iso(utcnow()),
                      verification_status="unavailable", confidence="none",
                      limitations=["Live weather could not be retrieved and no recent cached value exists. "
                                   "No simulated value was substituted."], error=error))


def fetch_visibility(segment_id: str, lat: float, lon: float,
                     mode: RequestedMode = RequestedMode.AUTO,
                     client: Optional[httpx.Client] = None) -> VisibilityResult:
    """LIVE -> CACHED -> UNAVAILABLE. SIMULATED only when explicitly requested."""
    seg = get_segment(segment_id)
    name = seg.name if seg else segment_id
    if mode == RequestedMode.SIMULATED:
        return simulated_visibility(segment_id, name, lat, lon)

    s = get_settings()
    key = f"wx:{round(lat, 2)}:{round(lon, 2)}"
    params = {
        "latitude": lat, "longitude": lon,
        "current": "temperature_2m,relative_humidity_2m,dew_point_2m,weather_code,visibility",
        "hourly": "visibility,relative_humidity_2m",
        "forecast_days": 2, "timezone": "GMT",
    }
    own = client is None
    client = client or httpx.Client(timeout=s.http_timeout_s)
    try:
        resp = client.get(s.open_meteo_base_url, params=params)
        resp.raise_for_status()
        fetched = iso(utcnow())
        result = normalize_open_meteo(resp.json(), segment_id, name, lat, lon, fetched)
        cache.cache_put(key, result.model_dump(mode="json"), fetched)
        return result
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        log.warning("open-meteo failed: %s", type(exc).__name__)
        hit = cache.cache_get(key, s.cache_ttl_s)
        if hit:
            value, fetched_iso, age = hit
            res = VisibilityResult.model_validate(value)
            res.meta.mode = DataMode.CACHED
            res.meta.fetched_at = fetched_iso
            res.meta.error = f"Live fetch failed ({type(exc).__name__}); showing value cached {age}s ago."
            res.meta.limitations = res.meta.limitations + [f"Cached value, retrieved {age} seconds ago."]
            res.meta.confidence = "low"
            return res
        return _unavailable(segment_id, name, lat, lon, f"{type(exc).__name__}: {exc}")
    finally:
        if own:
            client.close()
