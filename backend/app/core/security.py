"""Password hashing and random tokens."""

import asyncio
import hashlib
import secrets

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

MIN_PASSWORD, MAX_PASSWORD = 12, 128
_hasher = PasswordHasher()
# Checked when an account does not exist, so the answer takes as long as for one that does.
_NOBODY = _hasher.hash(secrets.token_urlsafe(24))
# Each hash needs 64 MB of memory. Four at a time keeps a burst of sign-ins from exhausting the server.
_slots = asyncio.Semaphore(4)

# Common passwords long enough to pass the length rule.
_COMMON = {
    "123456789012",
    "1234567890123",
    "password1234",
    "password12345",
    "passwordpassword",
    "qwertyuiop12",
    "qwertyuiop123",
    "iloveyou1234",
    "administrator",
    "motdepasse123",
    "azertyuiop12",
    "azertyuiop123",
}


def password_problem(password: str, email: str) -> str | None:
    """The reason a password is refused, or None. Length matters more than symbols, so none are demanded."""
    lowered = password.lower()
    if len(password) < MIN_PASSWORD:
        return "password_too_short"
    if len(password) > MAX_PASSWORD:
        return "password_too_long"
    if lowered in _COMMON or len(set(lowered)) < 5 or "corbel" in lowered:
        return "password_too_common"
    name = email.split("@")[0].lower()
    if lowered == email.lower() or (len(name) >= 5 and name in lowered):
        return "password_contains_email"
    return None


async def hash_password(password: str) -> str:
    async with _slots:
        return await asyncio.to_thread(_hasher.hash, password)


def _verify(stored: str | None, password: str) -> bool:
    try:
        _hasher.verify(stored or _NOBODY, password)
    except (VerificationError, InvalidHashError):
        return False
    return stored is not None


async def verify_password(stored: str | None, password: str) -> bool:
    async with _slots:
        return await asyncio.to_thread(_verify, stored, password)


def needs_rehash(stored: str) -> bool:
    return _hasher.check_needs_rehash(stored)


def new_token() -> tuple[str, bytes]:
    """A random token for the browser or an email, and the hash to store."""
    token = secrets.token_urlsafe(32)
    return token, hash_token(token)


def hash_token(token: str) -> bytes:
    # The token is 256 random bits, so a fast hash is enough here.
    return hashlib.sha256(token.encode()).digest()
