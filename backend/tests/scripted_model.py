"""A scripted Strands Model for tests: it emits real Strands stream events (tool use, then text) so the
REAL Strands Agent loop executes the REAL tools. Only the LLM's decisions are scripted."""
from __future__ import annotations

import json
from typing import Any, AsyncGenerator, Optional, Type, TypeVar

from pydantic import BaseModel
from strands.models import Model

T = TypeVar("T", bound=BaseModel)


class ScriptedModel(Model):
    def __init__(self, script: list[Any]):
        """script: list of turns. A turn is either a str (final text) or a list of (tool_name, input_dict)."""
        self.script = list(script)
        self.turn = 0

    def update_config(self, **model_config: Any) -> None:
        pass

    def get_config(self) -> Any:
        return {"model_id": "scripted-test-model"}

    async def structured_output(self, output_model: Type[T], prompt, system_prompt: Optional[str] = None, **kwargs):
        raise NotImplementedError
        yield  # pragma: no cover

    async def stream(self, messages, tool_specs=None, system_prompt=None, *, tool_choice=None,
                     system_prompt_content=None, **kwargs) -> AsyncGenerator[dict, None]:
        step = self.script[min(self.turn, len(self.script) - 1)]
        self.turn += 1
        yield {"messageStart": {"role": "assistant"}}
        if isinstance(step, str):
            yield {"contentBlockStart": {"start": {}}}
            yield {"contentBlockDelta": {"delta": {"text": step}}}
            yield {"contentBlockStop": {}}
            yield {"messageStop": {"stopReason": "end_turn"}}
        else:
            for i, (name, args) in enumerate(step):
                yield {"contentBlockStart": {"start": {"toolUse": {"toolUseId": f"tu-{self.turn}-{i}", "name": name}}}}
                yield {"contentBlockDelta": {"delta": {"toolUse": {"input": json.dumps(args)}}}}
                yield {"contentBlockStop": {}}
            yield {"messageStop": {"stopReason": "tool_use"}}
        yield {"metadata": {"usage": {"inputTokens": 1, "outputTokens": 1, "totalTokens": 2},
                            "metrics": {"latencyMs": 1}}}
