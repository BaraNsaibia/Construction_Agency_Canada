from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response

from app.core.config import get_settings
from app.core.db import Db
from app.modules.auth import service
from app.modules.auth.actor import SignedIn
from app.modules.auth.schemas import (
    Accepted,
    ChangePasswordInput,
    EmailInput,
    LinkPasswordInput,
    LoginInput,
    Me,
    ProfileInput,
    RegisterInput,
    SessionOut,
)

router = APIRouter(prefix="/auth", tags=["Account"])


def request_origin(request: Request) -> service.Origin:
    # Behind a reverse proxy, uvicorn replaces this address when FORWARDED_ALLOW_IPS names the proxy.
    return service.Origin(
        ip=request.client.host if request.client else "127.0.0.1", user_agent=request.headers.get("user-agent", "")
    )


From = Annotated[service.Origin, Depends(request_origin)]


def set_cookie(response: Response, session: service.NewSession) -> None:
    s = get_settings()
    response.set_cookie(
        s.cookie_name,
        session.token,
        max_age=session.max_age,
        path="/",
        secure=s.cookie_secure,
        httponly=True,
        samesite="lax",
    )


def clear_cookie(response: Response) -> None:
    s = get_settings()
    response.delete_cookie(s.cookie_name, path="/", secure=s.cookie_secure, httponly=True, samesite="lax")


@router.post("/register", status_code=202)
async def register(data: RegisterInput, db: Db, origin: From) -> Accepted:
    """Opens a client account and emails a confirmation link. The answer never says whether the address is known."""
    await service.register(db, data, origin)
    return Accepted()


@router.post("/login", status_code=204)
async def login(data: LoginInput, db: Db, origin: From, response: Response) -> None:
    """Starts a session in a cookie that scripts cannot read."""
    set_cookie(response, await service.login(db, data, origin))


@router.post("/logout", status_code=204)
async def logout(db: Db, actor: SignedIn, response: Response) -> None:
    """Ends this session."""
    await service.logout(db, actor)
    clear_cookie(response)


@router.post("/verify-email", status_code=204)
async def verify_email(data: LinkPasswordInput, db: Db, origin: From, response: Response) -> None:
    """Confirms the address of a client, with the emailed link and their password."""
    set_cookie(response, await service.verify_email(db, data, origin))


@router.post("/forgot-password", status_code=202)
async def forgot_password(data: EmailInput, db: Db, origin: From) -> Accepted:
    """Emails a link for a new password. The answer never says whether the address is known."""
    await service.forgot_password(db, data.email, origin)
    return Accepted()


@router.post("/reset-password", status_code=204)
async def reset_password(data: LinkPasswordInput, db: Db, origin: From) -> None:
    """Sets a password with an emailed link, also the first one of an invited employee, and ends all sessions."""
    await service.reset_password(db, data, origin)


@router.post("/change-password", status_code=204)
async def change_password(data: ChangePasswordInput, db: Db, actor: SignedIn, origin: From) -> None:
    """Changes the password of the signed-in person and ends their other sessions."""
    await service.change_password(db, actor, data.current_password, data.new_password, origin)


@router.get("/me")
async def me(db: Db, actor: SignedIn) -> Me:
    """The signed-in person."""
    return await service.me(db, actor)


@router.patch("/me")
async def update_me(data: ProfileInput, db: Db, actor: SignedIn) -> Me:
    """Changes one's own name, language and contact details."""
    return await service.update_profile(db, actor, data)


@router.get("/sessions")
async def sessions(db: Db, actor: SignedIn) -> list[SessionOut]:
    """Where this person is signed in."""
    return await service.list_sessions(db, actor)


@router.delete("/sessions/{session_id}", status_code=204)
async def end_session(session_id: int, db: Db, actor: SignedIn) -> None:
    """Ends one of one's own sessions."""
    await service.end_session(db, actor, session_id)
