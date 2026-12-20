"""Google Places API (New) provider: normalization + LIVE/CACHED/UNAVAILABLE semantics."""
from __future__ import annotations

import logging
from typing import Any, Optional

import httpx

from ..config import get_settings
from ..models import DataMeta, DataMode, RequestedMode, Stop, StopsResult, Verification
from ..utils import haversine_m, iso, utcnow, valid_coords
from . import cache
from .simulation import simulated_stops

log = logging.getLogger("fogline.places")

PLACES_URL = "https://places.googleapis.com/v1/places:searchNearby"
FIELD_MASK = ",".join([
    "places.id", "places.displayName", "places.location", "places.businessStatus",
    "places.currentOpeningHours", "places.primaryType", "places.types", "places.formattedAddress",
])
INCLUDED_TYPES = ["gas_station", "restaurant", "lodging", "rest_stop"]

PLACES_LIMITATIONS = [
    "Opening hours come from the provider and are not proof that the business is physically open or safe to reach in fog.",
    "Confirm with a traveler report or by phone where possible.",
]

CATEGORY_MAP = {"gas_station": "petrol_pump", "restaurant": "restaurant", "lodging": "shelter",
                "rest_stop": "rest_stop", "meal_takeaway": "restaurant", "cafe": "restaurant"}


def _category(primary: Optional[str], types: list[str]) -> str:
    if primary in CATEGORY_MAP:
        return CATEGORY_MAP[primary]
    for t in types or []:
        if t in CATEGORY_MAP:
            return CATEGORY_MAP[t]
    return "other"


def normalize_place(p: dict[str, Any], origin_lat: float, origin_lon: float, fetched_at: str) -> Optional[Stop]:
    """Normalize one Places (New) result. Returns None for unusable entries (no id / location)."""
    pid = p.get("id")
    loc = p.get("location") or {}
    lat, lon = loc.get("latitude"), loc.get("longitude")
    if not pid or not valid_coords(lat, lon):
        return None
    name = (p.get("displayName") or {}).get("text") or "Unnamed place"
    hours = p.get("currentOpeningHours") or {}
    open_now = hours.get("openNow") if isinstance(hours.get("openNow"), bool) else None
    meta = DataMeta(
        source="Google Places API (New)", mode=DataMode.LIVE, fetched_at=fetched_at,
        last_updated=fetched_at, verification_status="provider_reported",
        confidence="medium", limitations=list(PLACES_LIMITATIONS),
    )
    return Stop(
        stop_id=pid, name=name, category=_category(p.get("primaryType"), p.get("types") or []),
        latitude=float(lat), longitude=float(lon),
        distance_m=int(round(haversine_m(origin_lat, origin_lon, float(lat), float(lon)))),
        address=p.get("formattedAddress"), business_status=p.get("businessStatus"),
        open_now=open_now, hours_text=hours.get("weekdayDescriptions"), verification=Verification.UNKNOWN,
        meta=meta,
    )


def normalize_places(payload: dict, lat: float, lon: float, fetched_at: str) -> list[Stop]:
    if not isinstance(payload, dict):
        raise ValueError("Places payload is not an object")
    stops = [s for s in (normalize_place(p, lat, lon, fetched_at) for p in payload.get("places", []) or []) if s]
    stops.sort(key=lambda s: s.distance_m)
    return stops


def _unavailable(error: str) -> StopsResult:
    return StopsResult(available=False, stops=[], meta=DataMeta(
        source="Google Places API (New)", mode=DataMode.UNAVAILABLE, fetched_at=iso(utcnow()),
        verification_status="unavailable", confidence="none",
        limitations=["Live stop data could not be retrieved and no recent cached result exists. "
                     "No simulated stops were substituted."], error=error))


def fetch_nearby_stops(lat: float, lon: float, radius_m: int = 15000,
                       mode: RequestedMode = RequestedMode.AUTO,
                       client: Optional[httpx.Client] = None) -> StopsResult:
    if not valid_coords(lat, lon):
        raise ValueError("Invalid coordinates")
    if mode == RequestedMode.SIMULATED:
        return simulated_stops(lat, lon)

    s = get_settings()
    if not s.google_places_api_key:
        return _unavailable("GOOGLE_PLACES_API_KEY is not configured on the server.")
    key = f"pl:{round(lat, 2)}:{round(lon, 2)}:{radius_m}"
    body = {
        "includedTypes": INCLUDED_TYPES, "maxResultCount": 20, "rankPreference": "DISTANCE",
        "locationRestriction": {"circle": {"center": {"latitude": lat, "longitude": lon}, "radius": float(radius_m)}},
    }
    headers = {"X-Goog-Api-Key": s.google_places_api_key, "X-Goog-FieldMask": FIELD_MASK,
               "Content-Type": "application/json"}
    own = client is None
    client = client or httpx.Client(timeout=s.http_timeout_s)
    try:
        resp = client.post(PLACES_URL, json=body, headers=headers)
        resp.raise_for_status()
        fetched = iso(utcnow())
        stops = normalize_places(resp.json(), lat, lon, fetched)
        result = StopsResult(available=True, stops=stops, meta=DataMeta(
            source="Google Places API (New)", mode=DataMode.LIVE, fetched_at=fetched, last_updated=fetched,
            verification_status="provider_reported", confidence="medium", limitations=list(PLACES_LIMITATIONS)))
        cache.cache_put(key, result.model_dump(mode="json"), fetched)
        return result
    except (httpx.HTTPError, ValueError) as exc:
        # never log the request (contains the API key header) - only the exception class
        log.warning("google places failed: %s", type(exc).__name__)
        hit = cache.cache_get(key, s.cache_ttl_s)
        if hit:
            value, fetched_iso, age = hit
            res = StopsResult.model_validate(value)
            res.meta.mode = DataMode.CACHED
            res.meta.fetched_at = fetched_iso
            res.meta.confidence = "low"
            res.meta.error = f"Live fetch failed ({type(exc).__name__}); showing result cached {age}s ago."
            res.meta.limitations = res.meta.limitations + [f"Cached result, retrieved {age} seconds ago."]
            for st in res.stops:
                st.meta.mode = DataMode.CACHED
            return res
        status = getattr(getattr(exc, "response", None), "status_code", None)
        return _unavailable(f"{type(exc).__name__}" + (f" (HTTP {status})" if status else ""))
    finally:
        if own:
            client.close()
