"""TripAlerts repository: idempotent, debounced, atomically reserved alerts.

Item layout (single table, composite key):
  EVENT#<event_id>      one item per client/system event id (idempotency record)
  STATE#<alert_type>    one item per trip+alert type holding the debounce state

Reservation is a single DynamoDB transaction that (a) creates the EVENT item only if it does not
exist and (b) claims the STATE item only if there is no alert pending (lease) and the cooldown has
passed. Two concurrent callers therefore cannot both reserve.
"""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Optional

from botocore.exceptions import ClientError

from ..config import get_settings
from ..utils import iso, utcnow
from .client import from_ddb, to_ddb

TTL_SECONDS = 7 * 86400

OUTCOME_RESERVED = "reserved"
OUTCOME_DUPLICATE = "duplicate"
OUTCOME_COOLDOWN = "cooldown"
OUTCOME_IN_PROGRESS = "in_progress"


@dataclass
class Reservation:
    outcome: str
    alert: dict[str, Any]


def _is_cancel(e: ClientError) -> bool:
    return e.response["Error"]["Code"] == "TransactionCanceledException"


class AlertRepo:
    def __init__(self, resource):
        s = get_settings()
        self.table_name = s.trip_alerts_table
        self.table = resource.Table(self.table_name)
        self.client = resource.meta.client

    # ---- reads -----------------------------------------------------------
    def get_event(self, trip_id: str, event_id: str) -> Optional[dict[str, Any]]:
        r = self.table.get_item(Key={"trip_id": trip_id, "sk": f"EVENT#{event_id}"}, ConsistentRead=True)
        return from_ddb(r["Item"]) if r.get("Item") else None

    def get_state(self, trip_id: str, alert_type: str) -> Optional[dict[str, Any]]:
        r = self.table.get_item(Key={"trip_id": trip_id, "sk": f"STATE#{alert_type}"}, ConsistentRead=True)
        return from_ddb(r["Item"]) if r.get("Item") else None

    # ---- reservation -----------------------------------------------------
    def reserve(self, trip_id: str, event_id: str, alert_type: str,
                now: Optional[datetime] = None) -> Reservation:
        s = get_settings()
        now = now or utcnow()
        now_e = int(now.timestamp())

        existing = self.get_event(trip_id, event_id)
        if existing:
            if existing.get("status") == "failed":
                return self._retry_failed(trip_id, event_id, alert_type, existing, now)
            return Reservation(OUTCOME_DUPLICATE, existing)

        alert_id = str(uuid.uuid4())
        event_item = {
            "trip_id": trip_id, "sk": f"EVENT#{event_id}", "alert_id": alert_id, "event_id": event_id,
            "alert_type": alert_type, "status": "pending", "created_at": iso(now), "attempts": 1,
            "expires_at": now_e + TTL_SECONDS,
        }
        state_item = {
            "trip_id": trip_id, "sk": f"STATE#{alert_type}", "alert_type": alert_type, "status": "pending",
            "event_id": event_id, "alert_id": alert_id, "created_at": iso(now),
            "lease_until": now_e + s.alert_pending_lease_s, "cooldown_until": 0,
            "expires_at": now_e + TTL_SECONDS,
        }
        cond = ("attribute_not_exists(trip_id) OR (#st <> :pending AND cooldown_until <= :now) "
                "OR (#st = :pending AND lease_until <= :now)")
        try:
            self.client.transact_write_items(TransactItems=[
                {"Put": {"TableName": self.table_name, "Item": to_ddb(event_item),
                         "ConditionExpression": "attribute_not_exists(trip_id)"}},
                {"Put": {"TableName": self.table_name, "Item": to_ddb(state_item),
                         "ConditionExpression": cond, "ExpressionAttributeNames": {"#st": "status"},
                         "ExpressionAttributeValues": to_ddb({":pending": "pending", ":now": now_e})}},
            ])
            return Reservation(OUTCOME_RESERVED, event_item)
        except ClientError as e:
            if not _is_cancel(e):
                raise
        return self._classify_rejection(trip_id, event_id, alert_type, now)

    def _classify_rejection(self, trip_id: str, event_id: str, alert_type: str, now: datetime) -> Reservation:
        now_e = int(now.timestamp())
        ev = self.get_event(trip_id, event_id)
        if ev:  # a concurrent request with the same event id won the race
            return Reservation(OUTCOME_DUPLICATE, ev)
        st = self.get_state(trip_id, alert_type) or {}
        if st.get("status") == "pending" and st.get("lease_until", 0) > now_e:
            return Reservation(OUTCOME_IN_PROGRESS, st)
        # cooldown suppression: persist an audit record for this event id (idempotent)
        sup = {
            "trip_id": trip_id, "sk": f"EVENT#{event_id}", "alert_id": str(uuid.uuid4()), "event_id": event_id,
            "alert_type": alert_type, "status": "suppressed_cooldown", "created_at": iso(now),
            "cooldown_until": st.get("cooldown_until", 0), "expires_at": now_e + TTL_SECONDS,
        }
        try:
            self.table.put_item(Item=to_ddb(sup), ConditionExpression="attribute_not_exists(trip_id)")
            return Reservation(OUTCOME_COOLDOWN, sup)
        except ClientError as e:
            if e.response["Error"]["Code"] == "ConditionalCheckFailedException":
                ev = self.get_event(trip_id, event_id) or sup
                return Reservation(OUTCOME_DUPLICATE, ev)
            raise

    def _retry_failed(self, trip_id: str, event_id: str, alert_type: str, existing: dict[str, Any],
                      now: datetime) -> Reservation:
        """A previously failed event may be retried (safe retry) if the debounce state allows it."""
        s = get_settings()
        now_e = int(now.timestamp())
        names = {"#st": "status"}
        try:
            self.client.transact_write_items(TransactItems=[
                {"Update": {"TableName": self.table_name,
                            "Key": to_ddb({"trip_id": trip_id, "sk": f"EVENT#{event_id}"}),
                            "UpdateExpression": "SET #st = :pending, attempts = attempts + :one, retried_at = :t",
                            "ConditionExpression": "#st = :failed", "ExpressionAttributeNames": names,
                            "ExpressionAttributeValues": to_ddb({":pending": "pending", ":failed": "failed",
                                                                 ":one": 1, ":t": iso(now)})}},
                {"Update": {"TableName": self.table_name,
                            "Key": to_ddb({"trip_id": trip_id, "sk": f"STATE#{alert_type}"}),
                            "UpdateExpression": "SET #st = :pending, event_id = :eid, alert_id = :aid, "
                                                "lease_until = :lease",
                            "ConditionExpression": "attribute_not_exists(trip_id) OR "
                                                   "(#st <> :pending AND cooldown_until <= :now) OR "
                                                   "(#st = :pending AND lease_until <= :now)",
                            "ExpressionAttributeNames": names,
                            "ExpressionAttributeValues": to_ddb({
                                ":pending": "pending", ":eid": event_id, ":aid": existing["alert_id"],
                                ":lease": now_e + s.alert_pending_lease_s, ":now": now_e})}},
            ])
            existing = {**existing, "status": "pending", "attempts": existing.get("attempts", 1) + 1}
            return Reservation(OUTCOME_RESERVED, existing)
        except ClientError as e:
            if not _is_cancel(e):
                raise
        ev = self.get_event(trip_id, event_id) or existing
        st = self.get_state(trip_id, alert_type) or {}
        if ev.get("status") == "pending":
            return Reservation(OUTCOME_DUPLICATE, ev)  # another retry won
        if st.get("status") == "pending":
            return Reservation(OUTCOME_IN_PROGRESS, st)
        return Reservation(OUTCOME_COOLDOWN, {**ev, "cooldown_until": st.get("cooldown_until", 0)})

    # ---- completion ------------------------------------------------------
    def mark_sent(self, trip_id: str, event_id: str, alert_type: str, message_id: Optional[str],
                  now: Optional[datetime] = None) -> bool:
        s = get_settings()
        now = now or utcnow()
        cooldown_until = int(now.timestamp()) + s.alert_cooldown_minutes * 60
        names = {"#st": "status"}
        try:
            self.client.transact_write_items(TransactItems=[
                {"Update": {"TableName": self.table_name,
                            "Key": to_ddb({"trip_id": trip_id, "sk": f"EVENT#{event_id}"}),
                            "UpdateExpression": "SET #st = :sent, sent_at = :t, cooldown_until = :cd, sns_message_id = :m",
                            "ConditionExpression": "#st = :pending", "ExpressionAttributeNames": names,
                            "ExpressionAttributeValues": to_ddb({":sent": "sent", ":pending": "pending",
                                                                 ":t": iso(now), ":cd": cooldown_until,
                                                                 ":m": message_id or "unknown"})}},
                {"Update": {"TableName": self.table_name,
                            "Key": to_ddb({"trip_id": trip_id, "sk": f"STATE#{alert_type}"}),
                            "UpdateExpression": "SET #st = :sent, sent_at = :t, cooldown_until = :cd",
                            "ConditionExpression": "event_id = :eid AND #st = :pending",
                            "ExpressionAttributeNames": names,
                            "ExpressionAttributeValues": to_ddb({":sent": "sent", ":pending": "pending",
                                                                 ":t": iso(now), ":cd": cooldown_until,
                                                                 ":eid": event_id})}},
            ])
            return True
        except ClientError as e:
            if _is_cancel(e):
                return False
            raise

    def mark_failed(self, trip_id: str, event_id: str, alert_type: str, error: str,
                    now: Optional[datetime] = None) -> bool:
        """Release the reservation. cooldown_until=now so a retry is allowed immediately."""
        now = now or utcnow()
        names = {"#st": "status"}
        try:
            self.client.transact_write_items(TransactItems=[
                {"Update": {"TableName": self.table_name,
                            "Key": to_ddb({"trip_id": trip_id, "sk": f"EVENT#{event_id}"}),
                            "UpdateExpression": "SET #st = :failed, last_error = :err, failed_at = :t",
                            "ConditionExpression": "#st = :pending", "ExpressionAttributeNames": names,
                            "ExpressionAttributeValues": to_ddb({":failed": "failed", ":pending": "pending",
                                                                 ":err": error[:200], ":t": iso(now)})}},
                {"Update": {"TableName": self.table_name,
                            "Key": to_ddb({"trip_id": trip_id, "sk": f"STATE#{alert_type}"}),
                            "UpdateExpression": "SET #st = :failed, cooldown_until = :cd",
                            "ConditionExpression": "event_id = :eid AND #st = :pending",
                            "ExpressionAttributeNames": names,
                            "ExpressionAttributeValues": to_ddb({":failed": "failed", ":pending": "pending",
                                                                 ":cd": int(now.timestamp()), ":eid": event_id})}},
            ])
            return True
        except ClientError as e:
            if _is_cancel(e):
                return False
            raise
