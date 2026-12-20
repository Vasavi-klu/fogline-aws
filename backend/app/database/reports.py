"""FogReports repository. Idempotent writes via conditional put on report_id (= client event_id)."""
from __future__ import annotations

from typing import Any, Optional

from boto3.dynamodb.conditions import Attr, Key
from botocore.exceptions import ClientError

from ..config import get_settings
from ..models import CrowdReport, DataMode, ReportRequest
from ..services.verification import evaluate_report
from ..utils import iso, parse_ts, utcnow
from .client import from_ddb, to_ddb


class ReportRepo:
    def __init__(self, resource):
        self.table = resource.Table(get_settings().fog_reports_table)

    def save_report(self, req: ReportRequest) -> tuple[dict[str, Any], bool]:
        """Validate freshness, then conditionally write. Returns (item, created).

        A duplicate event_id returns the stored item with created=False (safe client retries).
        Stale / invalid reports are stored for audit with status=rejected so the rejection is visible.
        """
        s = get_settings()
        now = utcnow()
        draft = CrowdReport(
            report_id=req.event_id, report_type=req.report_type, segment_id=req.segment_id,
            stop_id=req.stop_id, source=req.source, reported_status=req.reported_status,
            visibility_m=req.visibility_m, note=req.note, reported_at=req.reported_at,
            mode=DataMode(req.mode))
        ev = evaluate_report(draft, None, now)
        ts = parse_ts(req.reported_at)
        item = {
            "report_id": req.event_id, "report_type": req.report_type, "segment_id": req.segment_id,
            "stop_id": req.stop_id, "source": req.source, "status": ev.status,
            "verification_status": ev.verification_status, "rejection_reason": ev.rejection_reason,
            "reported_status": req.reported_status, "visibility_m": req.visibility_m, "note": req.note,
            "reported_at": iso(ts) if ts else None, "received_at": iso(now),
            "received_epoch": int(now.timestamp()),
            # TTL is only eventual cleanup. Freshness is always computed from reported_at.
            "expires_at": int(now.timestamp()) + s.report_retention_hours * 3600,
            "mode": req.mode, "latitude": req.latitude, "longitude": req.longitude,
        }
        try:
            self.table.put_item(Item=to_ddb(item), ConditionExpression="attribute_not_exists(report_id)")
            return from_ddb(to_ddb(item)), True
        except ClientError as e:
            if e.response["Error"]["Code"] != "ConditionalCheckFailedException":
                raise
            existing = self.table.get_item(Key={"report_id": req.event_id}, ConsistentRead=True).get("Item")
            return from_ddb(existing or item), False

    def stop_reports(self, stop_id: str, mode: str = "live", limit: int = 25) -> list[CrowdReport]:
        resp = self.table.query(
            IndexName="ByStop", KeyConditionExpression=Key("stop_id").eq(stop_id),
            FilterExpression=Attr("mode").eq(mode), ScanIndexForward=False, Limit=limit)
        return [self._to_model(from_ddb(i)) for i in resp.get("Items", [])]

    def segment_reports(self, segment_id: str, mode: str = "live", limit: int = 25) -> list[dict[str, Any]]:
        resp = self.table.query(
            IndexName="BySegment", KeyConditionExpression=Key("segment_id").eq(segment_id),
            FilterExpression=Attr("mode").eq(mode), ScanIndexForward=False, Limit=limit)
        return [from_ddb(i) for i in resp.get("Items", [])]

    @staticmethod
    def _to_model(i: dict[str, Any]) -> CrowdReport:
        return CrowdReport(
            report_id=i["report_id"], report_type=i.get("report_type", "stop"), segment_id=i.get("segment_id"),
            stop_id=i.get("stop_id"), source=i.get("source", "unknown"), reported_status=i.get("reported_status"),
            visibility_m=i.get("visibility_m"), note=i.get("note"), reported_at=i.get("reported_at"),
            status=i.get("status", "accepted"), verification_status=i.get("verification_status", "unknown"),
            rejection_reason=i.get("rejection_reason"), mode=DataMode(i.get("mode", "live")))
