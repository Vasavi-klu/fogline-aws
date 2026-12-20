"""ActiveTrips repository: trip lifecycle, heartbeats, expired-heartbeat queries."""
from __future__ import annotations

import hashlib
import hmac
import secrets
from typing import Any, Optional

from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

from ..config import get_settings
from ..models import HeartbeatRequest, TripStartRequest, new_id
from ..utils import iso, mask_email, parse_ts, utcnow
from .client import from_ddb, to_ddb

MONITOR_ACTIVE = "ACTIVE"


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class TripNotActive(Exception):
    pass


class TripRepo:
    def __init__(self, resource):
        self.table = resource.Table(get_settings().active_trips_table)

    # ---- lifecycle -------------------------------------------------------
    def create_trip(self, req: TripStartRequest) -> tuple[dict[str, Any], str]:
        """Create a trip. Returns (item, plaintext_trip_token). Only the token hash is stored."""
        now = utcnow()
        trip_id = new_id()
        token = secrets.token_urlsafe(32)
        monitoring = req.consent_location_monitoring
        item = {
            "trip_id": trip_id, "traveler_id": new_id(), "traveler_name": req.traveler_name,
            "token_hash": _hash_token(token),
            "contact": {"email": req.contact_email, "name": req.contact_name},
            "consent_family_alerts": req.consent_family_alerts,
            "consent_location_monitoring": req.consent_location_monitoring,
            "consent_at": iso(now),
            "last_latitude": req.latitude, "last_longitude": req.longitude,
            "last_position_at": iso(now), "last_heartbeat": iso(now), "last_heartbeat_epoch": int(now.timestamp()),
            "fog_risk": "unknown", "trip_status": "active",
            "deadman_status": "monitoring" if monitoring else "off",
            "segment_id": req.segment_id, "mode": req.mode, "started_at": iso(now),
            "expires_at": int(now.timestamp()) + 3 * 86400,
        }
        if monitoring:
            item["monitor_key"] = MONITOR_ACTIVE
        self.table.put_item(Item=to_ddb(item), ConditionExpression="attribute_not_exists(trip_id)")
        return item, token

    def get_trip(self, trip_id: str) -> Optional[dict[str, Any]]:
        resp = self.table.get_item(Key={"trip_id": trip_id}, ConsistentRead=True)
        item = resp.get("Item")
        return from_ddb(item) if item else None

    @staticmethod
    def token_matches(trip: dict[str, Any], token: Optional[str]) -> bool:
        if not token or not trip:
            return False
        return hmac.compare_digest(trip.get("token_hash", ""), _hash_token(token))

    def end_trip(self, trip_id: str) -> None:
        self.table.update_item(
            Key={"trip_id": trip_id},
            UpdateExpression="SET trip_status = :e, deadman_status = :off, ended_at = :t REMOVE monitor_key",
            ConditionExpression="attribute_exists(trip_id)",
            ExpressionAttributeValues={":e": "ended", ":off": "off", ":t": iso(utcnow())})

    # ---- heartbeat -------------------------------------------------------
    def record_heartbeat(self, hb: HeartbeatRequest) -> dict[str, Any]:
        """Store the latest heartbeat atomically; only while the trip is active.
        If the dead-man alert already fired, a returning heartbeat re-arms monitoring."""
        now = utcnow()
        pos_ts = parse_ts(hb.position_timestamp) or now
        # never trust a future client timestamp for the "last verified location" time
        if pos_ts > now:
            pos_ts = now
        values = {
            ":hb": iso(now), ":hbe": int(now.timestamp()), ":lat": hb.latitude, ":lon": hb.longitude,
            ":pos": iso(pos_ts), ":active": "active", ":mon": MONITOR_ACTIVE, ":dm": "monitoring",
            ":risk": hb.fog_risk or "unknown",
        }
        expr = ("SET last_heartbeat = :hb, last_heartbeat_epoch = :hbe, last_latitude = :lat, "
                "last_longitude = :lon, last_position_at = :pos, fog_risk = :risk, "
                "deadman_status = :dm, monitor_key = :mon")
        if hb.accuracy_m is not None:
            expr += ", last_accuracy_m = :acc"
            values[":acc"] = hb.accuracy_m
        if hb.segment_id:
            expr += ", segment_id = :seg"
            values[":seg"] = hb.segment_id
        try:
            resp = self.table.update_item(
                Key={"trip_id": hb.trip_id}, UpdateExpression=expr,
                # only trips that opted in to location monitoring can be (re)armed
                ConditionExpression="trip_status = :active AND consent_location_monitoring = :yes",
                ExpressionAttributeValues=to_ddb({**values, ":yes": True}), ReturnValues="ALL_NEW")
        except ClientError as e:
            if e.response["Error"]["Code"] == "ConditionalCheckFailedException":
                # trip active but without monitoring consent: just refresh position fields without arming
                try:
                    resp = self.table.update_item(
                        Key={"trip_id": hb.trip_id},
                        UpdateExpression="SET last_heartbeat = :hb, last_heartbeat_epoch = :hbe, "
                                         "last_latitude = :lat, last_longitude = :lon, last_position_at = :pos",
                        ConditionExpression="trip_status = :active",
                        ExpressionAttributeValues=to_ddb({k: values[k] for k in
                                                          (":hb", ":hbe", ":lat", ":lon", ":pos", ":active")}),
                        ReturnValues="ALL_NEW")
                except ClientError as e2:
                    if e2.response["Error"]["Code"] == "ConditionalCheckFailedException":
                        raise TripNotActive(hb.trip_id) from e2
                    raise
            else:
                raise
        return from_ddb(resp["Attributes"])

    def set_deadman_status(self, trip_id: str, status: str, drop_monitor: bool = False) -> None:
        expr = "SET deadman_status = :s"
        if drop_monitor:
            expr += " REMOVE monitor_key"
        self.table.update_item(Key={"trip_id": trip_id}, UpdateExpression=expr,
                               ExpressionAttributeValues={":s": status})

    def set_fog_risk(self, trip_id: str, risk: str) -> None:
        self.table.update_item(Key={"trip_id": trip_id}, UpdateExpression="SET fog_risk = :r",
                               ExpressionAttributeValues={":r": risk})

    def expired_heartbeats(self, threshold_epoch: int) -> list[dict[str, Any]]:
        """Trips in the sparse MonitorIndex whose last heartbeat is older than the threshold."""
        items: list[dict[str, Any]] = []
        kwargs: dict[str, Any] = {
            "IndexName": "MonitorIndex",
            "KeyConditionExpression": Key("monitor_key").eq(MONITOR_ACTIVE) & Key("last_heartbeat_epoch").lt(threshold_epoch),
        }
        while True:
            resp = self.table.query(**kwargs)
            items.extend(from_ddb(i) for i in resp.get("Items", []))
            lek = resp.get("LastEvaluatedKey")
            if not lek:
                break
            kwargs["ExclusiveStartKey"] = lek
        return items

    @staticmethod
    def public_view(trip: dict[str, Any]) -> dict[str, Any]:
        """Trip view safe to return to the traveler: no token hash, masked contact email."""
        c = trip.get("contact") or {}
        return {
            "trip_id": trip["trip_id"], "traveler_name": trip.get("traveler_name"),
            "trip_status": trip.get("trip_status"), "deadman_status": trip.get("deadman_status"),
            "fog_risk": trip.get("fog_risk"), "last_latitude": trip.get("last_latitude"),
            "last_longitude": trip.get("last_longitude"), "last_heartbeat": trip.get("last_heartbeat"),
            "last_position_at": trip.get("last_position_at"), "segment_id": trip.get("segment_id"),
            "started_at": trip.get("started_at"), "mode": trip.get("mode"),
            "consent_family_alerts": trip.get("consent_family_alerts"),
            "consent_location_monitoring": trip.get("consent_location_monitoring"),
            "contact": {"name": c.get("name"), "email_masked": mask_email(c.get("email", ""))},
        }
