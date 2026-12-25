"""Claude's side of a conversation, played from a script. It speaks the real protocol, so our own code and the SDK run
as they do in production; only the thinking is missing.

Unit tests hand over the replies one by one. For the browser tests this file runs as a small server, and the replies
follow from what was asked: python scripted_claude.py"""

import json
import re
from collections.abc import Iterator
from itertools import count
from typing import Any

_numbers = count(1)


def text(words: str) -> dict[str, Any]:
    return {"type": "text", "text": words}


def thinking() -> dict[str, Any]:
    return {"type": "thinking", "thinking": "", "signature": f"signature-{next(_numbers)}"}


def use(tool: str, **arguments: Any) -> dict[str, Any]:
    return {"type": "tool_use", "id": f"toolu_{next(_numbers):06}", "name": tool, "input": arguments}


def reply(
    *content: dict[str, Any], stop: str | None = None, tokens: tuple[int, int, int] = (100, 0, 20)
) -> dict[str, Any]:
    """`tokens` are new input, input from the cache, and output."""
    asks = any(block["type"] == "tool_use" for block in content)
    fresh, cached, out = tokens
    return {
        "content": list(content),
        "stop_reason": stop or ("tool_use" if asks else "end_turn"),
        "usage": {
            "input_tokens": fresh,
            "cache_read_input_tokens": cached,
            "cache_creation_input_tokens": 0,
            "output_tokens": out,
        },
    }


def _delta(block: dict[str, Any]) -> Iterator[dict[str, Any]]:
    if block["type"] == "text":
        for part in re.findall(r"\S+\s*|\s+", block["text"]):
            yield {"type": "text_delta", "text": part}
    elif block["type"] == "tool_use":
        written = json.dumps(block["input"], ensure_ascii=False)
        for at in range(0, len(written), 40):
            yield {"type": "input_json_delta", "partial_json": written[at : at + 40]}
    elif block["type"] == "thinking":
        yield {"type": "signature_delta", "signature": block["signature"]}


def events(answer: dict[str, Any], model: str = "claude-opus-5-6") -> str:
    """The reply as the API streams it."""
    empty = {"text": {"text": ""}, "tool_use": {"input": {}}, "thinking": {"thinking": "", "signature": ""}}
    usage = answer["usage"]
    parts: list[dict[str, Any]] = [
        {
            "type": "message_start",
            "message": {
                "id": f"msg_{next(_numbers):06}", "type": "message", "role": "assistant", "model": model, "content": [],
                "stop_reason": None, "stop_sequence": None, "usage": usage | {"output_tokens": 1},
            },
        }
    ]  # fmt: skip
    for index, block in enumerate(answer["content"]):
        parts.append(
            {"type": "content_block_start", "index": index, "content_block": block | empty.get(block["type"], {})}
        )
        parts += [{"type": "content_block_delta", "index": index, "delta": delta} for delta in _delta(block)]
        parts.append({"type": "content_block_stop", "index": index})
    end = {"stop_reason": answer["stop_reason"], "stop_sequence": None}
    parts.append({"type": "message_delta", "delta": end, "usage": {"output_tokens": usage["output_tokens"]}})
    parts.append({"type": "message_stop"})
    return "".join(f"event: {part['type']}\ndata: {json.dumps(part, ensure_ascii=False)}\n\n" for part in parts)


# --- The script of the browser tests ---------------------------------------------------------------------------------


def _last_question(messages: list[dict[str, Any]]) -> tuple[str, list[dict[str, Any]]]:
    """What the person asked last, and the results of the steps taken since."""
    results: list[dict[str, Any]] = []
    for message in reversed(messages):
        if message["role"] != "user":
            continue
        words = [b["text"] for b in message["content"] if b["type"] == "text"]
        if words:
            return words[-1], results
        results = [b for b in message["content"] if b["type"] == "tool_result"] + results
    return "", results


def play(body: dict[str, Any]) -> dict[str, Any]:
    question, results = _last_question(body["messages"])
    told = [json.loads(r["content"]) for r in results]
    asked, last = question.lower(), told[-1] if told else {}
    if last.get("error"):
        return reply(text(f"That step was not carried out. {last['error'].split(': ', 1)[-1]}"))
    if "delayed" in asked:
        if not told:
            return reply(thinking(), use("analyze_project_performance", only_delayed=True))
        rows = last.get("rows", [])
        names = "\n".join(f"- {r['project_title']} ({r['project']})" for r in rows)
        return reply(
            text(
                f"{last['facts']['delayed_projects']} projects are delayed:\n\n{names}"
                if rows
                else "No project is delayed."
            )
        )
    if "give the task" in asked:
        # "Give the task <name> to <person>": the numbers come from the tools, as they would for Claude.
        if not told:
            return reply(thinking(), use("get_project_tasks"), use("get_employee_availability"))
        if len(told) == 2:
            wanted = re.search(r"give the task (.+) to (.+?)[.?!]?$", question, re.IGNORECASE)
            assert wanted
            task = next(r for r in told[0]["rows"] if r["task"] == wanted[1])
            person = next(r for r in told[1]["rows"] if r["employee"] == wanted[2])
            return reply(
                use(
                    "apply_task_reassignment",
                    task_id=task["task_id"],
                    employee_id=person["employee_id"],
                    reason="Asked for in the browser test",
                )
            )
        return reply(text("I proposed the change. It waits for an administrator, and nothing has changed yet."))
    if "report" in asked:
        if not told:
            return reply(use("get_overdue_tasks"))
        if len(told) == 1:
            return reply(
                use(
                    "generate_project_report",
                    title="Site report",
                    period="this_week",
                    commentary=f"**{told[0].get('total', 0)} tasks are late.** Look at them first.",
                )
            )
        return reply(text("The report for this week is saved."))
    if "remark" in asked:
        if not told:
            return reply(
                use("create_complaint", category="REMARK", subject="Dust on the balcony", description=question)
            )
        return reply(text("Please check the summary and send it with the button."))
    if "my projects" in asked or "mes projets" in asked:
        if not told:
            return reply(use("get_client_projects"))
        return reply(
            text(
                "\n".join(
                    f"- {r['project_title']} ({r['project']}): {r['progress_pct']} %" for r in last.get("rows", [])
                )
                or "None."
            )
        )
    return reply(text("I can look up projects, tasks, appointments and prices. What would you like to know?"))


if __name__ == "__main__":
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

    class Server(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            self.send_response(200)
            self.end_headers()

        def do_POST(self) -> None:
            body = json.loads(self.rfile.read(int(self.headers["content-length"])))
            answer = events(play(body)).encode()
            self.send_response(200)
            self.send_header("content-type", "text/event-stream")
            self.send_header("content-length", str(len(answer)))
            self.end_headers()
            self.wfile.write(answer)

    ThreadingHTTPServer(("0.0.0.0", 9100), Server).serve_forever()
