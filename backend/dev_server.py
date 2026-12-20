"""Run FogLine locally with NO AWS account: DynamoDB and SNS are in-memory (moto).

    cd backend && pip install -r requirements-dev.txt && python dev_server.py

- Live weather works if you have internet (Open-Meteo needs no key).
- Stops need GOOGLE_PLACES_API_KEY; otherwise use Demo mode in the UI (explicitly simulated data).
- "Sent" family alerts are captured in memory and printed here, not emailed.
- Bedrock is used only if your shell has AWS credentials with model access; otherwise the labelled
  deterministic pipeline runs the same tools.
"""
from __future__ import annotations

import os

os.environ.setdefault("AWS_ACCESS_KEY_ID", "local")
os.environ.setdefault("AWS_SECRET_ACCESS_KEY", "local")
os.environ.setdefault("AWS_DEFAULT_REGION", "ap-south-1")
os.environ.setdefault("ENABLE_DEADMAN_TEST", "true")

import boto3
import uvicorn
from moto import mock_aws

from app import config, container
from app.database import client as dbclient
from app.database.alerts import AlertRepo
from app.database.reports import ReportRepo
from app.database.trips import TripRepo
from app.deadman.checker import run_check
from app.notifications.sns import SnsNotifier

import asyncio
import threading
import time


def _deadman_loop(svc, interval_s: int):
    while True:
        time.sleep(interval_s)
        try:
            out = run_check(svc)
            if out["candidates"]:
                print("[deadman]", out)
        except Exception as e:  # pragma: no cover
            print("[deadman] error", type(e).__name__)


def main():
    mock = mock_aws()
    mock.start()
    s0 = config.Settings.from_env()
    res = boto3.resource("dynamodb", region_name=s0.aws_region)
    dbclient.reset_cached_resource()
    dbclient.create_tables(s0, res)
    sns = boto3.client("sns", region_name=s0.aws_region)
    topic = sns.create_topic(Name="fogline-local")["TopicArn"]
    s = config.Settings(**{**s0.__dict__, "sns_topic_arn": topic})
    config.set_settings(s)
    notifier = SnsNotifier(sns)
    real_publish = notifier.publish

    def logged_publish(subject, message, attributes=None):
        mid = real_publish(subject, message, attributes)
        print(f"\n[SNS mock] {subject}\n{message}\n")
        return mid
    notifier.publish = logged_publish  # type: ignore[assignment]
    svc = container.Services(ReportRepo(res), TripRepo(res), AlertRepo(res), notifier)
    container.set_services(svc)
    threading.Thread(target=_deadman_loop, args=(svc, 60 * s.monitor_interval_min), daemon=True).start()
    print("FogLine local API on http://localhost:8080  (in-memory DynamoDB + SNS; docs at /docs)")
    from app.main import app
    uvicorn.run(app, host="127.0.0.1", port=8080, log_level="info")


if __name__ == "__main__":
    main()
