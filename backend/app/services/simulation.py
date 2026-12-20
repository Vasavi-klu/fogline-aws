"""SIMULATED demonstration data. Only ever returned when the caller explicitly asks for it,
and every object is labelled mode=simulated. It is never substituted for a failed live call."""
from __future__ import annotations

from datetime import timedelta

from ..models import (CrowdReport, DataMeta, DataMode, FogSeverity, Stop, StopsResult,
                      Verification, VisibilityResult)
from ..utils import haversine_m, iso, utcnow

SIM_LIMITATION = "SIMULATED demonstration data. It does not describe real conditions."


def _sim_meta(source: str, status: str = "simulated") -> DataMeta:
    now = iso(utcnow())
    return DataMeta(source=source, mode=DataMode.SIMULATED, fetched_at=now, last_updated=now,
                    verification_status=status, confidence="low", limitations=[SIM_LIMITATION])


def simulated_visibility(segment_id: str, name: str, lat: float, lon: float) -> VisibilityResult:
    now = utcnow().replace(minute=0, second=0, microsecond=0)
    forecast = [120, 150, 220, 380, 520, 900, 1800, 4000]
    hourly = []
    from .weather import classify_visibility  # local import to avoid cycle
    for i, v in enumerate(forecast):
        hourly.append({"time": iso(now + timedelta(hours=i)), "visibility_m": v,
                       "severity": classify_visibility(v).value})
    return VisibilityResult(
        segment_id=segment_id, segment_name=name, latitude=lat, longitude=lon, available=True,
        visibility_m=120, severity=FogSeverity.DENSE, temperature_c=9.0, relative_humidity_pct=98.0,
        dew_point_c=8.8, weather_code=45, conditions="Fog (simulated)", fog_reported_by_model=True,
        hourly_visibility=hourly, meta=_sim_meta("FogLine demo simulator"))


# (stop_id, name, category, dlat, dlon, business_status, open_now, hours_text)
_SIM_STOPS = [
    ("sim-bp-001", "Highway Petrol Pump (Demo)", "petrol_pump", 0.020, 0.010, "OPERATIONAL", True,
     ["Open 24 hours (demo)"]),
    ("sim-dhaba-002", "Sai Krishna Dhaba (Demo)", "restaurant", -0.035, 0.020, "OPERATIONAL", True,
     ["Open 5:00 AM - 1:00 AM (demo)"]),
    ("sim-lodge-003", "Venkateswara Lodge (Demo)", "shelter", 0.050, -0.030, None, None, None),
    ("sim-fuel-004", "Ramesh Fuel Station (Demo)", "petrol_pump", 0.060, 0.045, "CLOSED_TEMPORARILY", False,
     ["Closed (demo)"]),
    ("sim-tiffin-005", "Vijaya Tiffins (Demo)", "restaurant", -0.080, -0.020, "OPERATIONAL", None, None),
]


def simulated_stop_reports() -> dict[str, list[CrowdReport]]:
    """Fresh report on the pump (12 min old), STALE report on the lodge (95 min old)."""
    now = utcnow()
    return {
        "sim-bp-001": [CrowdReport(report_id="sim-r1", report_type="stop", stop_id="sim-bp-001",
                                   source="traveler_app", reported_status="open",
                                   note="Lights on, fuel available (demo).",
                                   reported_at=iso(now - timedelta(minutes=12)), mode=DataMode.SIMULATED)],
        "sim-lodge-003": [CrowdReport(report_id="sim-r2", report_type="stop", stop_id="sim-lodge-003",
                                      source="traveler_app", reported_status="open",
                                      note="Rooms available (demo, deliberately stale).",
                                      reported_at=iso(now - timedelta(minutes=95)), mode=DataMode.SIMULATED)],
    }


def simulated_stops(lat: float, lon: float) -> StopsResult:
    stops: list[Stop] = []
    for sid, name, cat, dlat, dlon, bs, open_now, hours in _SIM_STOPS:
        slat, slon = lat + dlat, lon + dlon
        stops.append(Stop(
            stop_id=sid, name=name, category=cat, latitude=slat, longitude=slon,
            distance_m=int(round(haversine_m(lat, lon, slat, slon))), address="Simulated location",
            business_status=bs, open_now=open_now, hours_text=hours, verification=Verification.UNKNOWN,
            meta=_sim_meta("FogLine demo simulator", "simulated_provider_data")))
    stops.sort(key=lambda s: s.distance_m)
    return StopsResult(available=True, stops=stops, meta=_sim_meta("FogLine demo simulator"))
