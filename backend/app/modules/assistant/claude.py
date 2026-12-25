"""The only place that talks to Claude. Everything else works with plain messages.

Its library takes as long to load as the rest of the API together, so an installation without a key never loads it.
"""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable, Iterable
from dataclasses import dataclass
from functools import lru_cache
from typing import TYPE_CHECKING, Any

from app.core.config import get_settings
from app.modules.assistant.models import AiMessage

if TYPE_CHECKING:
    import anthropic

log = logging.getLogger("corbel.assistant")
MAX_TOKENS = 16_000
# If a safety check declines a question, another model answers it instead of nobody.
FALLBACK = "server-side-fallback-2026-07-01"
# A change to our instructions or tools must not make older conversations unusable.
BINDING = "thinking-binding-controls-2026-08-01"
# Stops after which there is no complete answer. Nothing such a message asks for is carried out.
PROBLEMS = {
    "refusal": "AI_DECLINED",
    "max_tokens": "AI_TOO_LONG",
    "model_context_window_exceeded": "AI_CONVERSATION_FULL",
    "schema_enforcement_failed": "AI_UNAVAILABLE",
    "server_timeout": "AI_UNAVAILABLE",
}


@dataclass(frozen=True)
class Reply:
    content: list[dict[str, Any]]
    stop: str
    problem: str | None
    model: str
    input_tokens: int
    cached_tokens: int
    output_tokens: int


class NoReply(Exception):
    """Claude could not be asked. The code says whose problem it is."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def configured() -> bool:
    return bool(get_settings().anthropic_api_key)


@lru_cache
def client() -> anthropic.AsyncAnthropic:
    import anthropic

    return anthropic.AsyncAnthropic(api_key=get_settings().anthropic_api_key, timeout=120, max_retries=2)


def _blocks(content: Iterable[Any]) -> list[dict[str, Any]]:
    """As they came, without what the library adds for its own use."""
    return [{k: v for k, v in block.to_dict().items() if k != "parsed_output"} for block in content]


def _spent(usage: Any) -> dict[str, int]:
    """All attempts together, when a second model had to help."""
    parts = [part for part in usage.iterations or [] if hasattr(part, "input_tokens")] or [usage]
    fresh = sum(p.input_tokens + (p.cache_creation_input_tokens or 0) for p in parts)
    cached = sum(p.cache_read_input_tokens or 0 for p in parts)
    return {
        "input_tokens": fresh + cached,
        "cached_tokens": cached,
        "output_tokens": sum(p.output_tokens for p in parts),
    }


async def ask(
    system: str, tools: list[dict[str, Any]], messages: list[dict[str, Any]], on_text: Callable[[str], Awaitable[None]]
) -> Reply:
    import anthropic

    settings = get_settings()
    try:
        async with client().beta.messages.stream(
            model=settings.assistant_model,
            max_tokens=MAX_TOKENS,
            betas=[FALLBACK, BINDING],
            fallbacks="default",
            thinking={"type": "adaptive", "block_binding": {"prefix_mismatch_behavior": "drop_block"}},
            output_config={"effort": settings.assistant_effort},
            cache_control={"type": "ephemeral"},
            system=system,
            tools=tools,  # type: ignore[arg-type]
            messages=messages,  # type: ignore[arg-type]
        ) as stream:
            async for text in stream.text_stream:
                await on_text(text)
            final = await stream.get_final_message()
    except (anthropic.AuthenticationError, anthropic.PermissionDeniedError, anthropic.PaymentRequiredError) as e:
        log.error("Claude refused our account: %s, request %s", e.status_code, e.request_id)
        raise NoReply("AI_ACCOUNT") from e
    except (anthropic.RateLimitError, anthropic.OverloadedError) as e:
        log.warning("Claude is busy: %s, request %s", e.status_code, e.request_id)
        raise NoReply("AI_BUSY") from e
    except anthropic.APIStatusError as e:
        log.error("Claude answered %s: %s, request %s", e.status_code, e.message, e.request_id)
        raise NoReply("AI_UNAVAILABLE") from e
    except (anthropic.APIError, ValueError) as e:
        # No connection, or an answer that could not be read.
        log.warning("No answer from Claude: %s", type(e).__name__)
        raise NoReply("AI_UNAVAILABLE") from e
    stop = final.stop_reason or "server_timeout"
    return Reply(
        content=_blocks(final.content), stop=stop, problem=PROBLEMS.get(stop), model=final.model,
        **_spent(final.usage),
    )  # fmt: skip


INTERRUPTED = "This step was cut off. Whether it was carried out is not known: look it up before you try again."
# From an attempt that another model continued, only the words can be sent back.
_ONLY_THEIRS = ("thinking", "redacted_thinking", "tool_use", "connector_text")


def _continued(content: list[dict[str, Any]]) -> list[dict[str, Any]]:
    last = max((i for i, block in enumerate(content) if block["type"] == "fallback"), default=-1)
    return [block for i, block in enumerate(content) if i > last or block["type"] not in _ONLY_THEIRS]


def history(rows: Iterable[AiMessage]) -> list[dict[str, Any]]:
    """The conversation as Claude may see it: without broken answers, and with a result for every step."""
    found: list[dict[str, Any]] = []
    for row in rows:
        if row.problem or not row.content:
            continue
        content = _continued(row.content) if row.role == "assistant" else row.content
        if found and found[-1]["role"] == "assistant":
            asked = [b["id"] for b in found[-1]["content"] if b["type"] == "tool_use"]
            given = {b.get("tool_use_id") for b in content} if row.role == "user" else set()
            missing = [
                {"type": "tool_result", "tool_use_id": key, "is_error": True, "content": INTERRUPTED}
                for key in asked
                if key not in given
            ]
            if missing:
                found.append({"role": "user", "content": missing})
        if content:
            found.append({"role": row.role, "content": content})
    return found
