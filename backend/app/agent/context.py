"""Request-scoped context + trace recorder shared by the agent tools.

Safety-critical inputs (who the traveler is, consent, event id, data mode) live HERE, not in tool
parameters the LLM can choose. The trace is written by the tool wrappers as they really execute."""
from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any, Optional

from ..models import RequestedMode, Stop, VisibilityResult
from ..utils import iso, utcnow


@dataclass
class TraceEvent:
    step: int
    tool: str
    input: dict[str, Any]
    status: str = "running"          # running | ok | error | rejected
    started_at: str = ""
    ended_at: Optional[str] = None
    duration_ms: Optional[int] = None
    output_summary: Optional[str] = None
    decisions: list[str] = field(default_factory=list)
    error: Optional[str] = None

    def to_dict(self) -> dict[str, Any]:
        return self.__dict__.copy()


@dataclass
class ToolContext:
    event_id: str
    latitude: float
    longitude: float
    segment_id: str
    segment_name: str
    data_mode: RequestedMode = RequestedMode.AUTO
    trip_id: Optional[str] = None
    allow_family_alert: bool = False
    services: Any = None
    # results captured from REAL tool executions
    visibility: Optional[VisibilityResult] = None
    stops: list[Stop] = field(default_factory=list)
    stops_meta: Any = None
    verified: dict[str, Stop] = field(default_factory=dict)
    alert_result: Optional[dict[str, Any]] = None
    trace: list[TraceEvent] = field(default_factory=list)
    cancelled: bool = False  # set when the agent run timed out; tools then refuse to run

    def begin(self, tool: str, inputs: dict[str, Any]) -> tuple[TraceEvent, float]:
        ev = TraceEvent(step=len(self.trace) + 1, tool=tool, input=inputs, started_at=iso(utcnow()))
        self.trace.append(ev)
        return ev, time.perf_counter()

    @staticmethod
    def end(ev: TraceEvent, t0: float, status: str, summary: Optional[str] = None,
            error: Optional[str] = None) -> None:
        ev.status = status
        ev.ended_at = iso(utcnow())
        ev.duration_ms = int((time.perf_counter() - t0) * 1000)
        ev.output_summary = summary
        ev.error = error

    def trace_dicts(self) -> list[dict[str, Any]]:
        return [t.to_dict() for t in self.trace]
