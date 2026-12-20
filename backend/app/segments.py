"""NH-16 corridor catalogue (approximate demonstration waypoints).

Coordinates are approximate town-level waypoints along NH-16 (Visakhapatnam to Nellore)
used for segment matching and the demo route. They are NOT survey-grade chainage.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

from .utils import haversine_m


@dataclass(frozen=True)
class Segment:
    segment_id: str
    name: str
    latitude: float
    longitude: float
    km_marker: int  # approximate cumulative km from Visakhapatnam (demo only)


NH16_SEGMENTS: tuple[Segment, ...] = (
    Segment("NH16-VSKP", "Visakhapatnam", 17.6868, 83.2185, 0),
    Segment("NH16-ANK", "Anakapalle", 17.6913, 83.0037, 42),
    Segment("NH16-TUNI", "Tuni", 17.3590, 82.5480, 112),
    Segment("NH16-RJY", "Rajahmundry", 17.0005, 81.8040, 190),
    Segment("NH16-ELR", "Eluru", 16.7107, 81.0952, 265),
    Segment("NH16-VJA", "Vijayawada", 16.5062, 80.6480, 330),
    Segment("NH16-GNT", "Guntur", 16.3067, 80.4365, 362),
    Segment("NH16-ONG", "Ongole", 15.5057, 80.0499, 480),
    Segment("NH16-NLR", "Nellore", 14.4426, 79.9865, 600),
)

_BY_ID = {s.segment_id: s for s in NH16_SEGMENTS}
MATCH_RADIUS_M = 40_000


def get_segment(segment_id: str) -> Optional[Segment]:
    return _BY_ID.get(segment_id)


def match_segment(lat: float, lon: float) -> tuple[Optional[Segment], float]:
    """Return (nearest segment, distance_m) or (None, distance) when outside the corridor."""
    best, best_d = None, float("inf")
    for s in NH16_SEGMENTS:
        d = haversine_m(lat, lon, s.latitude, s.longitude)
        if d < best_d:
            best, best_d = s, d
    if best is not None and best_d <= MATCH_RADIUS_M:
        return best, best_d
    return None, best_d
