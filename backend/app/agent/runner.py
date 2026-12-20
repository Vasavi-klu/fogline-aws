"""Agent orchestration.

Primary path: a real Strands Agent on Amazon Bedrock that decides which tools to call.
Fallback path: if the agent is disabled or Bedrock is unreachable / not enabled, the SAME four tools run
in a fixed pipeline. The response says which orchestrator ran and why; nothing is fabricated.

The final `recommendations` list is ALWAYS computed in code from verified tool output, and the family
alert is only ever sent through the guarded tool - the LLM only writes the explanatory text."""
from __future__ import annotations

import logging
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeout
from typing import Any, Optional

from ..config import get_settings
from ..models import AssistRequest, DataMode
from ..segments import get_segment, match_segment, NH16_SEGMENTS
from ..services.verification import rank_recommendations
from ..utils import iso, utcnow
from .context import ToolContext
from .tools import (build_tools, impl_get_nearby_stops, impl_get_visibility, impl_send_family_alert,
                    impl_verify_stop_freshness)

log = logging.getLogger("fogline.agent")

SYSTEM_PROMPT = """You are FogLine, a calm highway safety co-pilot for travelers in fog in India.
Rules:
- Use tools to get facts. Never invent visibility values, stop names, opening status or alert results.
- Typical sequence: get_visibility, get_nearby_stops, verify_stop_freshness for the best 1-2 candidate stops,
  then send_debounced_family_alert ONLY if the traveler asked to inform family.
- Verification levels are computed by the system. You cannot change them. Never call a stop open or safe unless its
  verification is traveler_confirmed, provider_open or provider_operational, and always say the level and that
  provider opening hours are not proof of physical availability.
- Visibility is a weather-model estimate, not a roadside measurement. Say so briefly.
- Report exactly what the alert tool returned (sent, duplicate, cooldown, rejected, failed).
- Keep the answer under 120 words, plain sentences, no markdown tables. The driver may be listening by voice.
- If data is unavailable, say so plainly and advise slowing down and stopping only at a safe pull-off."""


def resolve_segment(req: AssistRequest) -> tuple[str, str]:
    if req.segment_id and get_segment(req.segment_id):
        s = get_segment(req.segment_id)
        return s.segment_id, s.name
    seg, _ = match_segment(req.latitude, req.longitude)
    if seg:
        return seg.segment_id, seg.name
    return "OFF-CORRIDOR", "Off the NH-16 corridor"


def _templated_message(ctx: ToolContext) -> str:
    parts = []
    v = ctx.visibility
    if v and v.available:
        parts.append(f"Estimated visibility near {ctx.segment_name} is about {v.visibility_m} metres "
                     f"({v.severity.value.replace('_', ' ')}). This is a weather-model estimate, not a roadside measurement.")
    else:
        parts.append("Visibility data is unavailable right now. Slow down and use hazard lights.")
    recs = rank_recommendations(ctx.stops, 1)
    if recs:
        r = recs[0]
        parts.append(f"Nearest stop with usable evidence: {r.name}, {r.distance_m / 1000:.1f} km away, "
                     f"status {r.verification.value.replace('_', ' ')}. Provider hours do not prove it is open.")
    elif ctx.stops:
        parts.append("No nearby stop has reliable evidence of being open. Do not rely on any listed stop.")
    else:
        parts.append("Nearby stop data is unavailable.")
    if ctx.alert_result:
        st = ctx.alert_result.get("status")
        text = {"sent": "Your family has been notified.", "duplicate": "That update was already processed.",
                "suppressed_cooldown": "A family update was sent recently, so no new one was sent.",
                "rejected": f"Family alert not sent ({ctx.alert_result.get('reason')}).",
                "failed": "The family alert failed to send; it is safe to retry.",
                "in_progress": "A family alert is already being sent."}.get(st, f"Alert status: {st}.")
        parts.append(text)
    return " ".join(parts)


def _run_strands(ctx: ToolContext, req: AssistRequest, model=None) -> str:
    from strands import Agent
    s = get_settings()
    if model is None:
        from strands.models import BedrockModel
        model = BedrockModel(model_id=s.bedrock_model_id, region_name=s.aws_region, temperature=0.2, max_tokens=700)
    agent = Agent(model=model, tools=build_tools(ctx), system_prompt=SYSTEM_PROMPT, callback_handler=None)
    prompt = (f"Traveler message: {req.text}\n"
              f"Traveler position: {ctx.latitude:.5f}, {ctx.longitude:.5f} (segment {ctx.segment_id}, {ctx.segment_name}).\n"
              f"Family alert authorized by traveler for this request: {'yes' if ctx.allow_family_alert else 'no'}.")
    # run in a worker thread so a hung model call cannot exceed API Gateway's 30 s limit
    ex = ThreadPoolExecutor(max_workers=1)
    fut = ex.submit(agent, prompt)
    try:
        return str(fut.result(timeout=s.agent_timeout_s)).strip()
    except FuturesTimeout:
        ctx.cancelled = True  # tools refuse to run after the fallback takes over
        raise TimeoutError(f"agent exceeded {s.agent_timeout_s}s")
    finally:
        ex.shutdown(wait=False, cancel_futures=True)


def run_assist(req: AssistRequest, services, model=None) -> dict[str, Any]:
    s = get_settings()
    seg_id, seg_name = resolve_segment(req)
    ctx = ToolContext(event_id=req.event_id, latitude=req.latitude, longitude=req.longitude, segment_id=seg_id,
                      segment_name=seg_name, data_mode=req.data_mode, trip_id=req.trip_id,
                      allow_family_alert=req.allow_family_alert, services=services)
    wants_alert = req.allow_family_alert and any(
        w in req.text.lower() for w in ("family", "inform", "notify", "tell", "delayed", "parents", "wife",
                                        "husband", "mom", "dad", "home"))
    started = utcnow()
    orchestrator, orch_note, message = "deterministic_pipeline", None, None

    if req.use_agent and s.agent_enabled:
        try:
            message = _run_strands(ctx, req, model)
            orchestrator = "strands_agent_bedrock" if model is None else "strands_agent_custom_model"
            if not ctx.trace:
                orch_note = "The model answered without calling any tool; facts below were not tool-verified."
        except Exception as exc:
            orch_note = f"Strands/Bedrock unavailable ({type(exc).__name__}); ran the same tools in a fixed pipeline."
            log.warning("strands agent failed: %s", type(exc).__name__)
            message = None
    elif not req.use_agent:
        orch_note = "Agent disabled for this request; fixed tool pipeline used."
    else:
        orch_note = "AGENT_ENABLED=false on the server; fixed tool pipeline used."

    if message is None:
        if ctx.cancelled:
            # keep the timed-out agent's context cancelled (its tools now refuse to run) and continue on a fresh one
            old = ctx
            ctx = ToolContext(event_id=req.event_id, latitude=req.latitude, longitude=req.longitude,
                              segment_id=seg_id, segment_name=seg_name, data_mode=req.data_mode,
                              trip_id=req.trip_id, allow_family_alert=req.allow_family_alert, services=services)
            ctx.trace = list(old.trace)
        # run any tool not yet executed (idempotent where it matters: alerts keyed by event id)
        done = {e.tool for e in ctx.trace if e.status != "running"}
        if "get_visibility" not in done:
            impl_get_visibility(ctx, seg_id)
        if "get_nearby_stops" not in done:
            impl_get_nearby_stops(ctx, ctx.latitude, ctx.longitude)
        for st in rank_recommendations(ctx.stops, 2):
            if not any(e.tool == "verify_stop_freshness" and e.input.get("stop_id") == st.stop_id for e in ctx.trace):
                impl_verify_stop_freshness(ctx, st.stop_id)
        for st in ctx.stops:
            if st.rejected_reports and not any(e.tool == "verify_stop_freshness" and
                                               e.input.get("stop_id") == st.stop_id for e in ctx.trace):
                impl_verify_stop_freshness(ctx, st.stop_id)
        if wants_alert and "send_debounced_family_alert" not in done:
            best = rank_recommendations(ctx.stops, 1)
            impl_send_family_alert(ctx, best[0].stop_id if best else None)
        message = _templated_message(ctx)

    recs = rank_recommendations(ctx.stops, 3)
    modes = {m.value for m in ([ctx.visibility.meta.mode] if ctx.visibility else []) +
             ([ctx.stops_meta.mode] if ctx.stops_meta else [])}
    return {
        "event_id": req.event_id, "message": message, "orchestrator": orchestrator, "orchestrator_note": orch_note,
        "model_id": s.bedrock_model_id if orchestrator.startswith("strands") and model is None else None,
        "segment": {"segment_id": seg_id, "name": seg_name},
        "visibility": ctx.visibility.model_dump(mode="json") if ctx.visibility else None,
        "recommendations": [r.model_dump(mode="json") for r in recs],
        "stops": [x.model_dump(mode="json") for x in ctx.stops],
        "rejected_reports": [r.model_dump(mode="json") for x in ctx.stops for r in x.rejected_reports],
        "family_alert": ctx.alert_result,
        "trace": ctx.trace_dicts(),
        "data_modes": sorted(modes),
        "started_at": iso(started), "finished_at": iso(utcnow()),
        "disclaimer": "Verification levels are computed by FogLine code from timestamps and provider data. "
                      "Provider opening hours are not proof of physical availability.",
    }
