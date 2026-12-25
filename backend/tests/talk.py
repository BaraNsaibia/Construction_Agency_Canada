"""A conversation with an assistant whose replies are scripted."""

import json
from collections import deque
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx2
import pytest
from anthropic import AsyncAnthropic, DefaultAsyncHttpxClient
from conftest import Browser, Person, World
from scripted_claude import events, reply, text, use

from app.core.config import get_settings
from app.modules.assistant import claude


class Script:
    """Hands out the prepared replies in order and keeps what was sent."""

    def __init__(self) -> None:
        self.replies: deque[Any] = deque()
        self.sent: list[dict[str, Any]] = []

    async def answer(self, request: httpx2.Request) -> httpx2.Response:
        self.sent.append(json.loads(request.content))
        made = self.replies.popleft()
        if isinstance(made, int):
            return httpx2.Response(made, json={"type": "error", "error": {"type": "api_error", "message": "No"}})
        return httpx2.Response(200, headers={"content-type": "text/event-stream"}, text=events(made))


def scripted(monkeypatch: pytest.MonkeyPatch) -> Script:
    made = Script()
    http = DefaultAsyncHttpxClient(transport=httpx2.MockTransport(made.answer))
    monkeypatch.setattr(get_settings(), "anthropic_api_key", "test-key-that-opens-nothing")
    monkeypatch.setattr(claude, "client", lambda: AsyncAnthropic(api_key="test", max_retries=0, http_client=http))
    return made


class Talk:
    def __init__(self, script: Script, browser: Browser, agent: str = "assistant"):
        self.script, self.browser = script, browser
        self.id = browser.post("/assistant/conversations", {"agent": agent}).json()["id"]

    def ask(self, question: str, *replies: Any) -> list[tuple[str, dict[str, Any]]]:
        self.script.replies.extend(replies)
        response = self.browser.post(f"/assistant/conversations/{self.id}/messages", {"text": question})
        assert response.status_code == 200, response.text
        assert not self.script.replies, "not every reply was used"
        parts = [p.split("\n") for p in response.text.strip().split("\n\n")]
        return [(p[0].removeprefix("event: "), json.loads(p[1].removeprefix("data: "))) for p in parts]

    def act(self, tool: str, **arguments: Any) -> dict[str, Any]:
        """One step the model asks for, as the person's screen shows it."""
        happened = self.ask("Go on", reply(use(tool, **arguments)), reply(text("Well.")))
        return next(data for name, data in happened if name == "action")

    def read(self) -> dict[str, Any]:
        return self.browser.get(f"/assistant/conversations/{self.id}").json()


def task(
    world: World, project: str, assignee: Person | None = None, name: str = "Pour the slab", **columns: Any
) -> int:
    names = "".join(f", {c}" for c in columns)
    return world.sql(
        f"INSERT INTO tasks (project_id, name, assignee_id{names}) SELECT id, %s, %s{', %s' * len(columns)} FROM projects WHERE reference = %s RETURNING id",
        name, assignee and assignee.profile_id, *columns.values(), project,
    )  # fmt: skip


def day(offset: int) -> str:
    return str((datetime.now(UTC) + timedelta(days=offset)).date())
