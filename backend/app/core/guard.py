"""Checks made on every request before any route runs, and headers added to every response."""

from starlette.datastructures import Headers, MutableHeaders
from starlette.exceptions import HTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.errors import TOO_LARGE, reply
from app.core.storage import MAX_FILE, MAX_MODEL

MAX_BODY = 256 * 1024
# The only routes that accept a file end like this. A building model may be larger than a document.
UPLOADS = {"/model/files": MAX_MODEL, "/files": MAX_FILE}
CSRF_HEADER = "x-corbel-request"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
HEADERS = {
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
}


class RequestGuard:
    def __init__(self, app: ASGIApp, origins: list[str], docs_path: str | None):
        self.app, self.origins, self.docs_path = app, set(origins), docs_path

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers, received = Headers(scope=scope), 0
        path = scope["path"] if scope["method"] == "POST" else ""
        most = next((size + 1 for ending, size in UPLOADS.items() if path.endswith(ending)), MAX_BODY)

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start" and scope["path"] != self.docs_path:
                MutableHeaders(scope=message).update(HEADERS)
            await send(message)

        async def receive_limited() -> Message:
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > most:
                raise HTTPException(413)
            return message

        # A page on another site can send neither our header nor our origin.
        if scope["method"] not in SAFE_METHODS and (
            headers.get("origin") not in self.origins or CSRF_HEADER not in headers
        ):
            return await reply(403, "FOREIGN_REQUEST", "This request did not come from our site.")(
                scope, receive, send_with_headers
            )
        length = headers.get("content-length", "0")
        if not length.isdigit() or int(length) > most:
            return await reply(413, "TOO_LARGE", TOO_LARGE)(scope, receive, send_with_headers)
        await self.app(scope, receive_limited, send_with_headers)
