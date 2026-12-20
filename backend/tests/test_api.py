import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from conftest import iso_ago, uid


@pytest.fixture
def client(aws):
    return TestClient(create_app())


TRIP_BODY = {"traveler_name": "Ravi", "contact_email": "family@example.com", "contact_name": "Mom",
             "consent_family_alerts": True, "consent_location_monitoring": True,
             "latitude": 16.3067, "longitude": 80.4365, "segment_id": "NH16-GNT", "mode": "simulated"}


def start(client):
    r = client.post("/api/trips", json=TRIP_BODY)
    assert r.status_code == 201, r.text
    return r.json()


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_validation_errors_use_consistent_envelope(client):
    r = client.get("/api/weather", params={"latitude": 123, "longitude": 80})
    assert r.status_code == 422 and r.json()["error"]["code"] == "validation_error"
    r = client.post("/api/report", json={"event_id": "bad", "segment_id": "x"})
    assert r.status_code == 422
    r = client.post("/api/heartbeat", json={"trip_id": "x", "latitude": 99, "longitude": 0})
    assert r.status_code == 422
    r = client.post("/api/assist", json={"event_id": uid(), "text": "", "latitude": 1, "longitude": 1})
    assert r.status_code == 422


def test_weather_simulated_labelled(client):
    r = client.get("/api/weather", params={"latitude": 16.3067, "longitude": 80.4365, "mode": "simulated"})
    j = r.json()
    assert r.status_code == 200 and j["meta"]["mode"] == "simulated" and j["segment_id"] == "NH16-GNT"


def test_stops_simulated_includes_verification_and_rejections(client):
    j = client.get("/api/stops", params={"latitude": 16.3067, "longitude": 80.4365, "mode": "simulated"}).json()
    by = {s["stop_id"]: s for s in j["stops"]}
    assert by["sim-lodge-003"]["verification"] == "stale" and by["sim-lodge-003"]["rejected_reports"]
    assert j["recommendations"][0] == "sim-bp-001"


def test_stops_unconfigured_provider_is_unavailable_not_simulated(client, monkeypatch):
    from app import config
    config.set_settings(config.Settings(google_places_api_key=""))
    j = client.get("/api/stops", params={"latitude": 16.3, "longitude": 80.4}).json()
    assert j["available"] is False and j["meta"]["mode"] == "unavailable" and j["stops"] == []


def test_report_idempotent_via_http(client):
    body = {"event_id": uid(), "report_type": "fog", "segment_id": "NH16-GNT", "visibility_m": 90,
            "reported_at": iso_ago(1), "mode": "live"}
    a = client.post("/api/report", json=body)
    b = client.post("/api/report", json=body)
    assert a.status_code == 201 and b.status_code == 200 and b.json()["duplicate"] is True


def test_stale_report_over_http_is_rejected_visibly(client):
    body = {"event_id": uid(), "report_type": "stop", "stop_id": "p1", "reported_status": "open",
            "reported_at": iso_ago(75), "mode": "live"}
    j = client.post("/api/report", json=body).json()
    assert j["status"] == "rejected" and "stale_report" in j["rejection_reason"]


def test_trip_endpoints_require_token_and_hide_secrets(client):
    s = start(client)
    tid, tok = s["trip"]["trip_id"], s["trip_token"]
    assert client.get(f"/api/trips/{tid}").status_code == 401
    assert client.get(f"/api/trips/{tid}", headers={"X-Trip-Token": "wrong"}).status_code == 401
    assert client.get("/api/trips/unknown", headers={"X-Trip-Token": tok}).status_code == 401
    r = client.get(f"/api/trips/{tid}", headers={"X-Trip-Token": tok})
    j = r.json()
    assert r.status_code == 200 and "token_hash" not in j and "family@example.com" not in r.text
    assert j["contact"]["email_masked"].startswith("f***@")


def test_heartbeat_flow_and_end(client):
    s = start(client)
    tid, tok = s["trip"]["trip_id"], s["trip_token"]
    h = {"X-Trip-Token": tok}
    hb = {"trip_id": tid, "latitude": 16.31, "longitude": 80.44, "accuracy_m": 8}
    assert client.post("/api/heartbeat", json=hb).status_code == 401
    r = client.post("/api/heartbeat", json=hb, headers=h)
    assert r.status_code == 200 and r.json()["expires_after_s"] == 120
    assert client.post(f"/api/trips/{tid}/end", headers=h).status_code == 200
    assert client.post("/api/heartbeat", json=hb, headers=h).status_code == 409


def test_trip_requires_consent(client):
    r = client.post("/api/trips", json={**TRIP_BODY, "consent_family_alerts": False, "consent_location_monitoring": False})
    assert r.status_code == 400 and r.json()["error"]["code"] == "consent_required"


def test_assist_requires_trip_for_alerts_and_auth_for_trip(client):
    body = {"event_id": uid(), "text": "inform my family", "latitude": 16.3067, "longitude": 80.4365,
            "allow_family_alert": True, "data_mode": "simulated", "use_agent": False}
    assert client.post("/api/assist", json=body).status_code == 400
    s = start(client)
    assert client.post("/api/assist", json={**body, "trip_id": s["trip"]["trip_id"]}).status_code == 401
    r = client.post("/api/assist", json={**body, "trip_id": s["trip"]["trip_id"]}, headers={"X-Trip-Token": s["trip_token"]})
    j = r.json()
    assert r.status_code == 200 and j["family_alert"]["status"] == "sent" and j["recommendations"]
    # retry with the same event id: duplicate, no second message
    r2 = client.post("/api/assist", json={**body, "event_id": body["event_id"], "trip_id": s["trip"]["trip_id"]},
                     headers={"X-Trip-Token": s["trip_token"]}).json()
    assert r2["family_alert"]["status"] == "duplicate"


def test_deadman_test_endpoint_gated(client, settings):
    from app import config
    s = start(client)
    tid, tok = s["trip"]["trip_id"], s["trip_token"]
    assert client.post("/api/deadman-test", json={"trip_id": tid}).status_code == 401
    r = client.post("/api/deadman-test", json={"trip_id": tid}, headers={"X-Trip-Token": tok})
    assert r.status_code == 200 and "heartbeat_backdated_to_epoch" in r.json()
    config.set_settings(config.Settings(enable_deadman_test=False))
    assert client.post("/api/deadman-test", json={"trip_id": tid}, headers={"X-Trip-Token": tok}).status_code == 404


def test_cors_allows_only_configured_origin(client):
    ok = client.options("/api/weather", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"})
    bad = client.options("/api/weather", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert "access-control-allow-origin" not in bad.headers


def test_oversized_body_rejected(client):
    r = client.post("/api/report", content=b"x" * 40000, headers={"content-type": "application/json"})
    assert r.status_code == 413


def test_log_redaction():
    from app.utils import redact
    out = redact("mail family@example.com key AIzaSyA1234567890abcdefghijklmnopqrstu token " + "a" * 40)
    assert "family@example.com" not in out and "AIza" not in out and "a" * 40 not in out
