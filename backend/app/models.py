"""Pydantic models shared across the API, services and agent."""
from __future__ import annotations

import re
import uuid
from datetime import datetime
from enum import Enum
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

UUID_RE = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")


class DataMode(str, Enum):
    LIVE = "live"
    CACHED = "cached"
    SIMULATED = "simulated"
    UNAVAILABLE = "unavailable"


class RequestedMode(str, Enum):
    AUTO = "auto"            # live -> cached; never silently simulated
    SIMULATED = "simulated"  # explicit demo mode


class Verification(str, Enum):
    PROVIDER_OPERATIONAL = "provider_operational"
    PROVIDER_OPEN = "provider_open"
    TRAVELER_CONFIRMED = "traveler_confirmed"
    UNKNOWN = "unknown"
    CLOSED = "closed"
    STALE = "stale"


class FogSeverity(str, Enum):
    CLEAR = "clear"
    SHALLOW = "shallow"        # 500-1000 m
    MODERATE = "moderate"      # 200-500 m
    DENSE = "dense"            # 50-200 m
    VERY_DENSE = "very_dense"  # < 50 m
    UNKNOWN = "unknown"


class DataMeta(BaseModel):
    source: str
    mode: DataMode
    fetched_at: str                      # when we retrieved/produced it (ISO-8601 UTC)
    last_updated: Optional[str] = None   # provider observation/model time if known
    verification_status: str = "not_applicable"
    confidence: Literal["high", "medium", "low", "none"] = "medium"
    limitations: list[str] = Field(default_factory=list)
    error: Optional[str] = None


class Coordinates(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class VisibilityResult(BaseModel):
    segment_id: str
    segment_name: str
    latitude: float
    longitude: float
    available: bool
    visibility_m: Optional[int] = None
    severity: FogSeverity = FogSeverity.UNKNOWN
    temperature_c: Optional[float] = None
    relative_humidity_pct: Optional[float] = None
    dew_point_c: Optional[float] = None
    weather_code: Optional[int] = None
    conditions: Optional[str] = None
    fog_reported_by_model: Optional[bool] = None
    hourly_visibility: list[dict[str, Any]] = Field(default_factory=list)
    meta: DataMeta


class CrowdReport(BaseModel):
    report_id: str
    report_type: Literal["fog", "stop"]
    segment_id: Optional[str] = None
    stop_id: Optional[str] = None
    source: str
    reported_status: Optional[str] = None   # stop: open|closed ; fog: visibility text
    visibility_m: Optional[int] = None
    note: Optional[str] = None
    reported_at: Optional[str] = None
    status: str = "accepted"                # accepted|rejected
    verification_status: str = "unknown"
    rejection_reason: Optional[str] = None
    mode: DataMode = DataMode.LIVE


class Stop(BaseModel):
    stop_id: str
    name: str
    category: str
    latitude: float
    longitude: float
    distance_m: int
    address: Optional[str] = None
    business_status: Optional[str] = None
    open_now: Optional[bool] = None
    hours_text: Optional[list[str]] = None
    verification: Verification = Verification.UNKNOWN
    verification_reasons: list[str] = Field(default_factory=list)
    accepted_reports: list[CrowdReport] = Field(default_factory=list)
    rejected_reports: list[CrowdReport] = Field(default_factory=list)
    meta: DataMeta


class StopsResult(BaseModel):
    available: bool
    stops: list[Stop] = Field(default_factory=list)
    meta: DataMeta


# ----------------------------- API request models ---------------------------

class ReportRequest(BaseModel):
    event_id: str = Field(description="Client-generated UUID used for idempotency")
    report_type: Literal["fog", "stop"] = "fog"
    segment_id: Optional[str] = Field(default=None, max_length=64)
    stop_id: Optional[str] = Field(default=None, max_length=256)
    reported_status: Optional[Literal["open", "closed"]] = None
    visibility_m: Optional[int] = Field(default=None, ge=0, le=50000)
    note: Optional[str] = Field(default=None, max_length=280)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    reported_at: Optional[str] = Field(default=None, description="ISO-8601 time the traveler made the observation")
    source: Literal["traveler_app"] = "traveler_app"
    mode: Literal["live", "simulated"] = "live"

    @field_validator("event_id")
    @classmethod
    def _uuid(cls, v: str) -> str:
        if not UUID_RE.match(v):
            raise ValueError("event_id must be a UUID")
        return v.lower()

    @field_validator("note")
    @classmethod
    def _clean_note(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        return re.sub(r"[\x00-\x1f\x7f<>]", " ", v).strip()

    @model_validator(mode="after")
    def _shape(self):
        if self.report_type == "fog" and not self.segment_id:
            raise ValueError("segment_id is required for fog reports")
        if self.report_type == "stop" and (not self.stop_id or not self.reported_status):
            raise ValueError("stop_id and reported_status are required for stop reports")
        return self


class TripStartRequest(BaseModel):
    traveler_name: str = Field(min_length=1, max_length=60)
    contact_email: str = Field(min_length=3, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    contact_name: str = Field(default="Family", max_length=60)
    consent_family_alerts: bool
    consent_location_monitoring: bool
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    segment_id: Optional[str] = Field(default=None, max_length=64)
    mode: Literal["live", "simulated"] = "live"

    @field_validator("traveler_name", "contact_name")
    @classmethod
    def _strip(cls, v: str) -> str:
        return re.sub(r"[\x00-\x1f\x7f<>]", " ", v).strip()


class HeartbeatRequest(BaseModel):
    trip_id: str = Field(max_length=64)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    accuracy_m: Optional[float] = Field(default=None, ge=0, le=100000)
    position_timestamp: Optional[str] = None
    client_time: Optional[str] = None
    fog_risk: Optional[Literal["low", "elevated", "high", "unknown"]] = None
    segment_id: Optional[str] = Field(default=None, max_length=64)


class AssistRequest(BaseModel):
    event_id: str
    text: str = Field(min_length=1, max_length=500)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    accuracy_m: Optional[float] = Field(default=None, ge=0, le=100000)
    position_timestamp: Optional[str] = None
    segment_id: Optional[str] = Field(default=None, max_length=64)
    trip_id: Optional[str] = Field(default=None, max_length=64)
    allow_family_alert: bool = False
    data_mode: RequestedMode = RequestedMode.AUTO
    use_agent: bool = True

    @field_validator("event_id")
    @classmethod
    def _uuid(cls, v: str) -> str:
        if not UUID_RE.match(v):
            raise ValueError("event_id must be a UUID")
        return v.lower()

    @field_validator("text")
    @classmethod
    def _clean(cls, v: str) -> str:
        return re.sub(r"[\x00-\x1f\x7f]", " ", v).strip()


def new_id() -> str:
    return str(uuid.uuid4())
