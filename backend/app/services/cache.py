"""Tiny in-process TTL cache. Per Lambda container only (documented limitation)."""
from __future__ import annotations

import time
from typing import Any, Optional

_STORE: dict[str, tuple[float, Any, str]] = {}


def cache_put(key: str, value: Any, fetched_at_iso: str) -> None:
    _STORE[key] = (time.time(), value, fetched_at_iso)


def cache_get(key: str, max_age_s: int) -> Optional[tuple[Any, str, int]]:
    """Return (value, original_fetched_at_iso, age_s) if present and not too old."""
    item = _STORE.get(key)
    if not item:
        return None
    stored, value, fetched_iso = item
    age = int(time.time() - stored)
    if age > max_age_s:
        return None
    return value, fetched_iso, age


def cache_clear() -> None:
    _STORE.clear()
