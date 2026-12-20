"""AWS Lambda entry point for the EventBridge-scheduled Dead-Man's Switch checker."""
from __future__ import annotations

import logging

from ..config import get_settings
from ..container import get_services
from .checker import run_check

logging.getLogger().setLevel(get_settings().log_level)


def lambda_handler(event, context):
    return run_check(get_services())
