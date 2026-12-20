"""SNS publishing. Email is the default channel; SMS needs extra India-specific setup (docs/deployment.md)."""
from __future__ import annotations

import hashlib
import logging
from typing import Optional

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from ..config import get_settings

log = logging.getLogger("fogline.sns")


class NotificationError(Exception):
    pass


def contact_key(email: str) -> str:
    """Stable, non-reversible routing key for a contact's email (used as an SNS message attribute / filter).
    Per-CONTACT (not per-trip) so the same address can be subscribed once and receive alerts for every journey."""
    return hashlib.sha256((email or "").strip().lower().encode()).hexdigest()[:24]


class SnsNotifier:
    def __init__(self, client=None):
        s = get_settings()
        self.topic_arn = s.sns_topic_arn
        self.client = client or boto3.client("sns", region_name=s.aws_region)

    def publish(self, subject: str, message: str, attributes: Optional[dict[str, str]] = None) -> str:
        """Publish and return the SNS MessageId. Raises NotificationError on any failure."""
        if not self.topic_arn:
            raise NotificationError("SNS_TOPIC_ARN is not configured")
        attrs = {k: {"DataType": "String", "StringValue": v} for k, v in (attributes or {}).items()}
        try:
            resp = self.client.publish(TopicArn=self.topic_arn, Subject=subject[:99], Message=message,
                                       MessageAttributes=attrs)
            return resp["MessageId"]
        except (ClientError, BotoCoreError) as exc:
            log.error("sns publish failed: %s", type(exc).__name__)
            raise NotificationError(f"SNS publish failed: {type(exc).__name__}") from exc

    def subscribe_contact(self, trip_id: str, email: str) -> str:
        """Subscribe the family contact's email to the topic, filtered to messages carrying that contact's key.

        SNS sends a confirmation email; no message is delivered until the contact confirms. The filter is per contact,
        not per trip, so a second journey for the same contact reuses the confirmed subscription instead of conflicting
        with it. (`trip_id` is accepted for backward compatibility and is not used in the filter.)
        Returns 'pending_confirmation' (or raises NotificationError)."""
        import json
        if not self.topic_arn:
            raise NotificationError("SNS_TOPIC_ARN is not configured")
        try:
            self.client.subscribe(
                TopicArn=self.topic_arn, Protocol="email", Endpoint=email, ReturnSubscriptionArn=True,
                Attributes={"FilterPolicy": json.dumps({"contact_key": [contact_key(email)]}),
                            "FilterPolicyScope": "MessageAttributes"})
            return "pending_confirmation"
        except (ClientError, BotoCoreError) as exc:
            log.error("sns subscribe failed: %s", type(exc).__name__)
            raise NotificationError(f"SNS subscribe failed: {type(exc).__name__}") from exc
