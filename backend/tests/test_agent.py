"""Agent tool execution. The Strands agent loop and the tools are REAL; only the LLM decisions are scripted."""
import pytest

from app.agent.context import ToolContext
from app.agent.runner import run_assist
from app.agent.tools import (impl_get_nearby_stops, impl_get_visibility, impl_send_family_alert,
                             impl_verify_stop_freshness)
from app.models import AssistRequest, RequestedMode
from conftest import uid
from scripted_model import ScriptedModel

LAT, LON = 16.3067, 80.4365


def _ctx(aws, **kw):
    base = dict(event_id=uid(), latitude=LAT, longitude=LON, segment_id="NH16-GNT", segment_name="Guntur",
                data_mode=RequestedMode.SIMULATED, services=aws)
    base.update(kw)
    return ToolContext(**base)


def _req(**kw):
    base = dict(event_id=uid(), text="Visibility is very low. Find a safe open stop and inform my family that I'm delayed.",
                latitude=LAT, longitude=LON, data_mode=RequestedMode.SIMULATED)
    base.update(kw)
    return AssistRequest(**base)


def test_tools_record_real_trace_and_rejections(aws):
    ctx = _ctx(aws)
    v = impl_get_visibility(ctx, "NH16-GNT")
    s = impl_get_nearby_stops(ctx, LAT, LON)
    f = impl_verify_stop_freshness(ctx, "sim-lodge-003")
    assert v["data_mode"] == "simulated" and v["visibility_m"] == 120
    assert s["available"] and len(ctx.stops) == 5
    assert f["verification"] == "stale" and f["rejected_reports"] == 1
    tools = [e.tool for e in ctx.trace]
    assert tools == ["get_visibility", "get_nearby_stops", "verify_stop_freshness"]
    assert all(e.status in ("ok", "rejected") and e.started_at and e.ended_at and e.duration_ms is not None for e in ctx.trace)
    assert any("REJECTED report" in d and "stale_report" in d for d in ctx.trace[1].decisions)
    assert ctx.trace[2].status == "rejected"


def test_tool_overrides_hallucinated_arguments(aws):
    ctx = _ctx(aws)
    impl_get_visibility(ctx, "NH16-MADE-UP")
    assert "overridden" in ctx.trace[0].decisions[0]
    impl_get_nearby_stops(ctx, 0.0, 0.0)  # model invents coordinates far away
    assert "using traveler GPS" in ctx.trace[1].decisions[0]
    assert ctx.stops  # still searched at the traveler position


def test_verify_unknown_stop_errors_cleanly(aws):
    ctx = _ctx(aws)
    out = impl_verify_stop_freshness(ctx, "ghost")
    assert out["error"] == "stop_not_found" and ctx.trace[0].status == "error"


def test_alert_tool_blocked_without_traveler_authorization(aws, trip):
    t, _ = trip
    ctx = _ctx(aws, trip_id=t["trip_id"], allow_family_alert=False)
    r = impl_send_family_alert(ctx, None)
    assert r["status"] == "rejected" and r["reason"] == "traveler_did_not_authorize_alert"
    assert ctx.trace[0].status == "rejected"


def test_alert_tool_sends_once_and_never_names_closed_stop(aws, trip, monkeypatch):
    t, _ = trip
    sent = []
    real = aws.notifier.publish
    monkeypatch.setattr(aws.notifier, "publish", lambda subj, body, attrs=None: (sent.append(body), real(subj, body, attrs))[1])
    ev = uid()
    ctx = _ctx(aws, trip_id=t["trip_id"], allow_family_alert=True, event_id=ev)
    impl_get_visibility(ctx, "NH16-GNT")
    impl_get_nearby_stops(ctx, LAT, LON)
    r = impl_send_family_alert(ctx, "sim-fuel-004")   # model tries to name the CLOSED stop
    assert r["status"] == "sent"
    assert "Ramesh Fuel" not in sent[0] and "Planned safe stop: Highway Petrol Pump (Demo)" in sent[0]
    assert "[DEMO" not in sent[0] or t["mode"] == "simulated"
    ctx2 = _ctx(aws, trip_id=t["trip_id"], allow_family_alert=True, event_id=ev, visibility=None)
    ctx2.verified, ctx2.stops = ctx.verified, ctx.stops
    assert impl_send_family_alert(ctx2, None)["status"] == "duplicate" and len(sent) == 1


def test_real_strands_agent_executes_real_tools(aws, trip):
    t, _ = trip
    model = ScriptedModel([
        [("get_visibility", {"segment_id": "NH16-GNT"}), ("get_nearby_stops", {"latitude": LAT, "longitude": LON})],
        [("verify_stop_freshness", {"stop_id": "sim-lodge-003"}), ("send_debounced_family_alert", {"stop_id": "sim-bp-001"})],
        "Dense fog (about 120 m). Highway Petrol Pump is traveler confirmed. Your family has been notified.",
    ])
    out = run_assist(_req(trip_id=t["trip_id"], allow_family_alert=True), aws, model=model)
    assert out["orchestrator"] == "strands_agent_custom_model"
    assert [e["tool"] for e in out["trace"]] == ["get_visibility", "get_nearby_stops", "verify_stop_freshness",
                                                 "send_debounced_family_alert"]
    assert out["family_alert"]["status"] == "sent"
    assert out["recommendations"][0]["stop_id"] == "sim-bp-001"
    assert any(r["rejection_reason"].startswith("stale_report") for r in out["rejected_reports"])
    assert "notified" in out["message"]
    assert out["data_modes"] == ["simulated"]


def test_llm_cannot_force_alert_when_not_authorized(aws, trip):
    t, _ = trip
    model = ScriptedModel([[("send_debounced_family_alert", {"stop_id": ""})], "Done."])
    out = run_assist(_req(trip_id=t["trip_id"], allow_family_alert=False), aws, model=model)
    assert out["family_alert"]["status"] == "rejected" and out["family_alert"]["sent"] is False
    assert aws.alerts.get_state(t["trip_id"], "family_delay") is None


def test_fallback_pipeline_when_bedrock_fails_is_labelled(aws, trip, monkeypatch):
    t, _ = trip

    def boom(*a, **k):
        raise RuntimeError("AccessDeniedException: model access not enabled")
    monkeypatch.setattr("app.agent.runner._run_strands", boom)
    out = run_assist(_req(trip_id=t["trip_id"], allow_family_alert=True), aws)
    assert out["orchestrator"] == "deterministic_pipeline" and "unavailable" in out["orchestrator_note"]
    assert {"get_visibility", "get_nearby_stops", "send_debounced_family_alert"} <= {e["tool"] for e in out["trace"]}
    assert out["family_alert"]["status"] == "sent"


def test_pipeline_without_agent_flag_and_unavailable_data_is_honest(aws, settings):
    from app import config
    config.set_settings(config.Settings(google_places_api_key="", sns_topic_arn=settings.sns_topic_arn))
    out = run_assist(_req(data_mode=RequestedMode.AUTO, use_agent=False, latitude=16.3067, longitude=80.4365), aws)
    assert out["orchestrator"] == "deterministic_pipeline"
    assert out["recommendations"] == [] and "unavailable" in out["message"].lower()
    stops_event = next(e for e in out["trace"] if e["tool"] == "get_nearby_stops")
    assert stops_event["status"] == "error" and "GOOGLE_PLACES_API_KEY" in stops_event["error"]


def test_agent_timeout_cancels_old_tools_and_falls_back(aws, trip, monkeypatch):
    import time
    from app import config
    t, _ = trip
    s = config.get_settings()
    config.set_settings(config.Settings(**{**s.__dict__, "agent_timeout_s": 1}))

    class SlowModel(ScriptedModel):
        async def stream(self, *a, **k):
            import asyncio
            await asyncio.sleep(3)
            async for e in super().stream(*a, **k):
                yield e
    out = run_assist(_req(trip_id=t["trip_id"], allow_family_alert=False), aws, model=SlowModel(["late answer"]))
    assert out["orchestrator"] == "deterministic_pipeline" and "TimeoutError" in out["orchestrator_note"]
    assert {e["tool"] for e in out["trace"]} >= {"get_visibility", "get_nearby_stops"}
