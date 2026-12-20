"""Lightweight service container so API, agent and Lambda handlers share wiring (and tests can override it)."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Optional

from .database.alerts import AlertRepo
from .database.client import _cached_resource
from .database.reports import ReportRepo
from .database.trips import TripRepo
from .notifications.sns import SnsNotifier


@dataclass
class Services:
    reports: ReportRepo
    trips: TripRepo
    alerts: AlertRepo
    notifier: SnsNotifier


_services: Optional[Services] = None


def get_services() -> Services:
    global _services
    if _services is None:
        res = _cached_resource()
        _services = Services(ReportRepo(res), TripRepo(res), AlertRepo(res), SnsNotifier())
    return _services


def set_services(s: Optional[Services]) -> None:
    global _services
    _services = s
