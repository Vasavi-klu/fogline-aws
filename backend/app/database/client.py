"""DynamoDB resource factory, number helpers and local table creation (used by tests / DynamoDB Local).

Table definitions here mirror infrastructure/template.yaml.
"""
from __future__ import annotations

from decimal import Decimal
from functools import lru_cache
from typing import Any

import boto3

from ..config import Settings, get_settings


def to_ddb(obj: Any) -> Any:
    """Recursively convert floats to Decimal and drop None values (DynamoDB rejects floats)."""
    if isinstance(obj, float):
        return Decimal(str(obj))
    if isinstance(obj, dict):
        return {k: to_ddb(v) for k, v in obj.items() if v is not None}
    if isinstance(obj, (list, tuple)):
        return [to_ddb(v) for v in obj]
    return obj


def from_ddb(obj: Any) -> Any:
    if isinstance(obj, Decimal):
        return int(obj) if obj == obj.to_integral_value() else float(obj)
    if isinstance(obj, dict):
        return {k: from_ddb(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [from_ddb(v) for v in obj]
    return obj


def get_resource(settings: Settings | None = None):
    s = settings or get_settings()
    kwargs: dict[str, Any] = {"region_name": s.aws_region}
    if s.dynamodb_endpoint_url:
        kwargs["endpoint_url"] = s.dynamodb_endpoint_url
    return boto3.resource("dynamodb", **kwargs)


@lru_cache(maxsize=1)
def _cached_resource():
    return get_resource()


def reset_cached_resource() -> None:
    _cached_resource.cache_clear()


def table_definitions(s: Settings) -> list[dict[str, Any]]:
    S, N = "S", "N"
    return [
        {
            "TableName": s.fog_reports_table,
            "BillingMode": "PAY_PER_REQUEST",
            "KeySchema": [{"AttributeName": "report_id", "KeyType": "HASH"}],
            "AttributeDefinitions": [
                {"AttributeName": "report_id", "AttributeType": S},
                {"AttributeName": "segment_id", "AttributeType": S},
                {"AttributeName": "stop_id", "AttributeType": S},
                {"AttributeName": "received_epoch", "AttributeType": N},
            ],
            "GlobalSecondaryIndexes": [
                {"IndexName": "BySegment", "KeySchema": [
                    {"AttributeName": "segment_id", "KeyType": "HASH"},
                    {"AttributeName": "received_epoch", "KeyType": "RANGE"}],
                 "Projection": {"ProjectionType": "ALL"}},
                {"IndexName": "ByStop", "KeySchema": [
                    {"AttributeName": "stop_id", "KeyType": "HASH"},
                    {"AttributeName": "received_epoch", "KeyType": "RANGE"}],
                 "Projection": {"ProjectionType": "ALL"}},
            ],
        },
        {
            "TableName": s.active_trips_table,
            "BillingMode": "PAY_PER_REQUEST",
            "KeySchema": [{"AttributeName": "trip_id", "KeyType": "HASH"}],
            "AttributeDefinitions": [
                {"AttributeName": "trip_id", "AttributeType": S},
                {"AttributeName": "monitor_key", "AttributeType": S},
                {"AttributeName": "last_heartbeat_epoch", "AttributeType": N},
            ],
            "GlobalSecondaryIndexes": [
                {"IndexName": "MonitorIndex", "KeySchema": [
                    {"AttributeName": "monitor_key", "KeyType": "HASH"},
                    {"AttributeName": "last_heartbeat_epoch", "KeyType": "RANGE"}],
                 "Projection": {"ProjectionType": "ALL"}},
            ],
        },
        {
            "TableName": s.trip_alerts_table,
            "BillingMode": "PAY_PER_REQUEST",
            "KeySchema": [
                {"AttributeName": "trip_id", "KeyType": "HASH"},
                {"AttributeName": "sk", "KeyType": "RANGE"},
            ],
            "AttributeDefinitions": [
                {"AttributeName": "trip_id", "AttributeType": S},
                {"AttributeName": "sk", "AttributeType": S},
            ],
        },
    ]


def create_tables(settings: Settings | None = None, resource=None) -> None:
    """Create all tables (idempotent). For tests and DynamoDB Local only; AWS uses SAM."""
    s = settings or get_settings()
    res = resource or get_resource(s)
    existing = {t.name for t in res.tables.all()}
    for d in table_definitions(s):
        if d["TableName"] not in existing:
            res.create_table(**d)
