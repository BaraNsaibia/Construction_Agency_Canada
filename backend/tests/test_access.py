"""Who can reach what."""

from conftest import World, error

from app.main import create_app

PUBLIC = {
    ("GET", "/health"),
    ("GET", "/public/site"),
    ("POST", "/public/requests"),
    ("POST", "/public/contact"),
    ("POST", "/auth/login"),
    ("POST", "/auth/forgot-password"),
    ("POST", "/auth/reset-password"),
}
ADMIN = {
    ("POST", "/auth/logout"),
    ("GET", "/auth/me"),
    ("POST", "/auth/change-password"),
    ("GET", "/inbox"),
    ("GET", "/inbox/{reference}"),
    ("PUT", "/inbox/{reference}/handled"),
}

ROUTES = {
    (method.upper(), path.removeprefix("/api/v1"))
    for path, methods in create_app().openapi()["paths"].items()
    for method in methods
}


def test_every_route_has_a_stated_audience() -> None:
    """A new route fails here until someone decides who may use it."""
    assert ROUTES == PUBLIC | ADMIN


def test_the_written_reference_is_current() -> None:
    import reference

    assert reference.TARGET.read_text(encoding="utf-8") == reference.text(), "Run: python -m tests.reference"


def test_visitors_reach_only_the_public_routes(world: World) -> None:
    visitor = world.visitor()
    for method, path in sorted(ADMIN):
        address = path.replace("{reference}", "Q-1")
        assert visitor.call(method, address, json=None if method == "GET" else {}).status_code == 401, path


def test_requests_from_other_sites_are_refused(world: World) -> None:
    browser = world.person().signed_in()
    for headers in ({"Origin": "https://evil.example"}, {"Origin": ""}, {"Origin": "null"}):
        assert error(browser.post("/auth/logout", headers=headers)) == "FOREIGN_REQUEST"
    del browser.http.headers["X-Corbel-Request"]
    assert error(browser.post("/auth/logout")) == "FOREIGN_REQUEST"
    assert browser.get("/auth/me").status_code == 200


def test_errors_share_one_format_and_reveal_nothing(world: World) -> None:
    visitor = world.visitor()
    assert error(visitor.get("/nothing-here")) == "NOT_FOUND"
    assert error(visitor.get("/auth/login")) == "METHOD_NOT_ALLOWED"
    assert error(visitor.call("POST", "/auth/login", content=b"{" * 10)) == "VALIDATION_FAILED"
    assert visitor.call("POST", "/auth/login", content=b"x" * 300_000).status_code == 413

    async def chunks():
        for _ in range(10):
            yield b"x" * 50_000

    assert visitor.call("POST", "/auth/login", content=chunks()).status_code == 413
    assert visitor.get("/health").headers["x-content-type-options"] == "nosniff"
