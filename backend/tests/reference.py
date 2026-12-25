"""Writes docs/api-reference.md from the API itself and from the audiences that test_access.py enforces.

Run from backend/: .venv/Scripts/python -m tests.reference. A test fails while the file is out of date."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import test_access as access

from app.main import create_app

TARGET = Path(__file__).parents[2] / "docs" / "api-reference.md"
AUDIENCES = (
    ("Anyone", access.PUBLIC), ("Signed in", access.EVERYONE), ("Client", access.CLIENT),
    ("Staff", access.STAFF), ("Manager, administrator", access.MANAGERS), ("Administrator", access.ADMIN),
)  # fmt: skip


def text() -> str:
    lines = [
        "# API reference", "",
        "Made from the API by `backend/tests/reference.py`; do not edit it by hand. [11. API](11-api.md) explains the "
        "rules that all addresses share. With the development services running, http://localhost:8000/api/docs also "
        "shows every field.", "",
        "All addresses begin with `/api/v1`. **Who** says which role may use an address at all. Which records they "
        "then see is narrower: a client sees their own, an employee their projects.",
    ]  # fmt: skip
    groups: dict[str, list[str]] = {}
    for path, methods in create_app().openapi()["paths"].items():
        short = path.removeprefix("/api/v1")
        for method, about in methods.items():
            who = next(name for name, routes in AUDIENCES if (method.upper(), short) in routes)
            said = " ".join(about["description"].split())
            groups.setdefault(about["tags"][0], []).append(f"| `{method.upper()}` | `{short}` | {said} | {who} |")
    for name, rows in groups.items():
        lines += ["", f"## {name}", "", "| | Address | What it does | Who |", "|---|---|---|---|", *rows]
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    TARGET.write_text(text(), encoding="utf-8", newline="\n")
    print(f"Wrote {TARGET}")
