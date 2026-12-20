"""Central configuration. All values come from environment variables (see .env.example).

Nothing secret is hard-coded. Secrets (Google API key, admin key) are injected by
SAM parameters / SSM at deploy time and are never sent to the browser.
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, default))
    except (TypeError, ValueError):
        return default


def _bool(name: str, default: bool = False) -> bool:
    v = os.getenv(name)
    if v is None:
        return default
    return v.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    aws_region: str = "ap-south-1"
    # DynamoDB
    fog_reports_table: str = "FogLine-FogReports"
    active_trips_table: str = "FogLine-ActiveTrips"
    trip_alerts_table: str = "FogLine-TripAlerts"
    dynamodb_endpoint_url: str | None = None  # for DynamoDB Local
    # SNS
    sns_topic_arn: str = ""
    # Providers
    google_places_api_key: str = ""
    open_meteo_base_url: str = "https://api.open-meteo.com/v1/forecast"
    http_timeout_s: float = 8.0
    cache_ttl_s: int = 900
    # Bedrock / Strands
    bedrock_model_id: str = "global.amazon.nova-2-lite-v1:0"
    agent_enabled: bool = True
    agent_timeout_s: int = 20
    # Reliability thresholds
    report_freshness_minutes: int = 60
    report_retention_hours: int = 12
    report_max_future_skew_s: int = 300
    alert_cooldown_minutes: int = 30
    alert_pending_lease_s: int = 120
    # Dead-man's switch
    heartbeat_interval_s: int = 30
    heartbeat_expiry_s: int = 120
    monitor_interval_min: int = 1
    deadman_location_stale_min: int = 15
    # Security
    allowed_origins: tuple[str, ...] = field(default_factory=lambda: ("http://localhost:5173",))
    admin_key: str = ""
    enable_deadman_test: bool = False
    app_env: str = "dev"
    log_level: str = "INFO"

    @classmethod
    def from_env(cls) -> "Settings":
        origins = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173")
        return cls(
            aws_region=os.getenv("AWS_REGION", os.getenv("AWS_DEFAULT_REGION", "ap-south-1")),
            fog_reports_table=os.getenv("FOG_REPORTS_TABLE", "FogLine-FogReports"),
            active_trips_table=os.getenv("ACTIVE_TRIPS_TABLE", "FogLine-ActiveTrips"),
            trip_alerts_table=os.getenv("TRIP_ALERTS_TABLE", "FogLine-TripAlerts"),
            dynamodb_endpoint_url=os.getenv("DYNAMODB_ENDPOINT_URL") or None,
            sns_topic_arn=os.getenv("SNS_TOPIC_ARN", ""),
            google_places_api_key=os.getenv("GOOGLE_PLACES_API_KEY", ""),
            open_meteo_base_url=os.getenv("OPEN_METEO_BASE_URL", "https://api.open-meteo.com/v1/forecast"),
            http_timeout_s=float(os.getenv("HTTP_TIMEOUT_S", "8")),
            cache_ttl_s=_int("CACHE_TTL_S", 900),
            bedrock_model_id=os.getenv("BEDROCK_MODEL_ID", "global.amazon.nova-2-lite-v1:0"),
            agent_enabled=_bool("AGENT_ENABLED", True),
            agent_timeout_s=_int("AGENT_TIMEOUT_S", 20),
            report_freshness_minutes=_int("REPORT_FRESHNESS_MINUTES", 60),
            report_retention_hours=_int("REPORT_RETENTION_HOURS", 12),
            alert_cooldown_minutes=_int("ALERT_COOLDOWN_MINUTES", 30),
            alert_pending_lease_s=_int("ALERT_PENDING_LEASE_S", 120),
            heartbeat_interval_s=_int("HEARTBEAT_INTERVAL_S", 30),
            heartbeat_expiry_s=_int("HEARTBEAT_EXPIRY_S", 120),
            monitor_interval_min=_int("MONITOR_INTERVAL_MIN", 1),
            deadman_location_stale_min=_int("DEADMAN_LOCATION_STALE_MIN", 15),
            allowed_origins=tuple(o.strip() for o in origins.split(",") if o.strip()),
            admin_key=os.getenv("ADMIN_KEY", ""),
            enable_deadman_test=_bool("ENABLE_DEADMAN_TEST", False),
            app_env=os.getenv("APP_ENV", "dev"),
            log_level=os.getenv("LOG_LEVEL", "INFO"),
        )


_settings: Settings | None = None


def get_settings() -> Settings:
    global _settings
    if _settings is None:
        _settings = Settings.from_env()
    return _settings


def set_settings(s: Settings | None) -> None:
    """Used by tests to inject configuration."""
    global _settings
    _settings = s
