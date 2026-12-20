from __future__ import annotations

import os
import uuid
from datetime import datetime, timedelta, timezone

import boto3
import pytest
from moto import mock_aws

os.environ.setdefault("AWS_ACCESS_KEY_ID", "testing")
os.environ.setdefault("AWS_SECRET_ACCESS_KEY", "testing")
os.environ.setdefault("AWS_SESSION_TOKEN", "testing")
os.environ.setdefault("AWS_DEFAULT_REGION", "ap-south-1")
os.environ["APP_ENV"] = "dev"

from app import config, container
from app.database import client as dbclient
from app.database.alerts import AlertRepo
from app.database.reports import ReportRepo
from app.database.trips import TripRepo
from app.models import TripStartRequest
from app.notifications.sns import SnsNotifier
from app.services import cache


@pytest.fixture
def settings():
    s = config.Settings(aws_region="ap-south-1", sns_topic_arn="", google_places_api_key="test-key",
                        enable_deadman_test=True, admin_key="admin-secret",
                        allowed_origins=("http://localhost:5173",))
    config.set_settings(s)
    yield s
    config.set_settings(None)


@pytest.fixture
def aws(settings):
    with mock_aws():
        dbclient.reset_cached_resource()
        res = boto3.resource("dynamodb", region_name="ap-south-1")
        dbclient.create_tables(settings, res)
        sns = boto3.client("sns", region_name="ap-south-1")
        topic = sns.create_topic(Name="fogline-test")["TopicArn"]
        s2 = config.Settings(**{**settings.__dict__, "sns_topic_arn": topic})
        config.set_settings(s2)
        svc = container.Services(ReportRepo(res), TripRepo(res), AlertRepo(res), SnsNotifier(sns))
        container.set_services(svc)
        cache.cache_clear()
        yield svc
        container.set_services(None)
        dbclient.reset_cached_resource()


@pytest.fixture
def trip(aws):
    req = TripStartRequest(traveler_name="Ravi", contact_email="family@example.com", contact_name="Mom",
                           consent_family_alerts=True, consent_location_monitoring=True,
                           latitude=16.3067, longitude=80.4365, segment_id="NH16-GNT", mode="live")
    item, token = aws.trips.create_trip(req)
    return item, token


def uid() -> str:
    return str(uuid.uuid4())


def iso_ago(minutes: float) -> str:
    return (datetime.now(timezone.utc) - timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%M:%SZ")
