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


@router.post("/login", status_code=204)
async def login(data: LoginInput, db: Db, origin: From, response: Response) -> None:
    """Starts a session in a cookie that scripts cannot read."""
    set_cookie(response, await service.login(db, data, origin))


@router.post("/logout", status_code=204)
async def logout(db: Db, admin: SignedIn, response: Response) -> None:
    """Ends this session."""
    await service.logout(db, admin)
    clear_cookie(response)


@router.post("/forgot-password", status_code=202)
async def forgot_password(data: EmailInput, db: Db, origin: From) -> Accepted:
    """Emails a link for a new password. The answer never says whether the address is known."""
    await service.forgot_password(db, data.email, origin)
    return Accepted()


@router.post("/reset-password", status_code=204)
async def reset_password(data: LinkPasswordInput, db: Db, origin: From) -> None:
    """Sets a password with an emailed link, also the first one of an invited administrator, and ends all sessions."""
    await service.reset_password(db, data, origin)


@router.post("/change-password", status_code=204)
async def change_password(data: ChangePasswordInput, db: Db, admin: SignedIn, origin: From) -> None:
    """Changes the password of the signed-in person and ends their other sessions."""
    await service.change_password(db, admin, data.current_password, data.new_password, origin)


@router.get("/me")
async def me(db: Db, admin: SignedIn) -> Me:
    """The signed-in person."""
    return await service.me(db, admin)
