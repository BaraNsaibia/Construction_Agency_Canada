"""One error format for the whole API: a stable code, a plain message and, for forms, the fields concerned."""

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException

TOO_LARGE = "This is more than we can accept in one request."
log = logging.getLogger("corbel")


class FieldProblem(BaseModel):
    field: str
    code: str


class ErrorDetail(BaseModel):
    code: str
    message: str
    fields: list[FieldProblem] = []


class ErrorResponse(BaseModel):
    error: ErrorDetail


class AppError(Exception):
    def __init__(
        self,
        status: int,
        code: str,
        message: str,
        fields: dict[str, str] | None = None,
        headers: dict[str, str] | None = None,
    ):
        super().__init__(message)
        self.status, self.code, self.message, self.headers = status, code, message, headers
        self.fields = [FieldProblem(field=k, code=v) for k, v in (fields or {}).items()]


def not_found() -> AppError:
    """Also used for records outside the caller's scope, so their existence stays unknown."""
    return AppError(404, "NOT_FOUND", "This record does not exist or is not available to you.")


def reply(
    status: int,
    code: str,
    message: str,
    fields: list[FieldProblem] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    body = ErrorResponse(error=ErrorDetail(code=code, message=message, fields=fields or []))
    return JSONResponse(body.model_dump(), status, headers)


def install(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def known(_: Request, e: AppError) -> JSONResponse:
        return reply(e.status, e.code, e.message, e.fields, e.headers)

    @app.exception_handler(RequestValidationError)
    async def invalid(_: Request, e: RequestValidationError) -> JSONResponse:
        # Never repeat what was sent: it may contain a password.
        fields = [
            FieldProblem(field=".".join(str(p) for p in item["loc"][1:]) or "body", code=item["type"])
            for item in e.errors()
        ]
        return reply(422, "VALIDATION_FAILED", "Some values are missing or not valid.", fields)

    @app.exception_handler(HTTPException)
    async def http(_: Request, e: HTTPException) -> JSONResponse:
        known = {
            404: ("NOT_FOUND", "This address does not exist."),
            405: ("METHOD_NOT_ALLOWED", "This address does not accept this method."),
            413: ("TOO_LARGE", TOO_LARGE),
        }
        code, message = known.get(e.status_code, ("REQUEST_REFUSED", "This request could not be read."))
        return reply(e.status_code, code, message, headers=dict(e.headers or {}))

    @app.exception_handler(Exception)
    async def unexpected(request: Request, e: Exception) -> JSONResponse:
        log.error("Unhandled error on %s %s", request.method, request.url.path, exc_info=e)
        return reply(500, "SERVER_ERROR", "Something went wrong on our side. Nothing was saved.")
