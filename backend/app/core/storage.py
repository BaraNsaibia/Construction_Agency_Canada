"""Private files. Callers see only a key, so this folder can become object storage without changing them."""

import asyncio
import hashlib
import re
import secrets
from collections.abc import AsyncIterator
from dataclasses import dataclass
from pathlib import Path

from app.core.clock import now
from app.core.config import get_settings
from app.core.errors import AppError

MAX_FILE = 20 * 1024 * 1024
MAX_MODEL = 100 * 1024 * 1024

# First bytes, type, extension. What a file claims to be is never trusted.
_SIGNATURES = [
    (re.compile(rb"%PDF-"), "application/pdf", "pdf"),
    (re.compile(rb"\x89PNG\r\n\x1a\n"), "image/png", "png"),
    (re.compile(rb"\xff\xd8\xff"), "image/jpeg", "jpg"),
    (re.compile(rb"RIFF.{4}WEBP", re.DOTALL), "image/webp", "webp"),
    (re.compile(rb".{4}ftyp(heic|heix|mif1)", re.DOTALL), "image/heic", "heic"),
    (re.compile(rb"AC10\d\d"), "image/vnd.dwg", "dwg"),
]

MODELS = [
    (re.compile(rb"glTF\x02\0\0\0"), "model/gltf-binary", "glb"),
    (re.compile(rb"(\xef\xbb\xbf)?\s*ISO-10303-2"), "application/x-step", "ifc"),
]


@dataclass(frozen=True)
class Stored:
    key: str
    mime_type: str
    extension: str
    size: int
    sha256: bytes


def path_of(key: str) -> Path:
    root = Path(get_settings().files_dir).resolve()
    path = (root / key).resolve()
    if not path.is_relative_to(root):
        raise ValueError("file key leaves the storage folder")
    return path


Signatures = list[tuple[re.Pattern[bytes], str, str]]


def detect(head: bytes, kinds: Signatures = _SIGNATURES) -> tuple[str, str] | None:
    return next(((mime, ext) for pattern, mime, ext in kinds if pattern.match(head)), None)


async def save(chunks: AsyncIterator[bytes], kinds: Signatures = _SIGNATURES, most: int = MAX_FILE) -> Stored:
    """Writes to a temporary name first. A file that is refused or interrupted leaves nothing behind."""
    folder = f"{now():%Y/%m}"
    partial = path_of(f"{folder}/{secrets.token_hex(16)}.part")
    await asyncio.to_thread(partial.parent.mkdir, parents=True, exist_ok=True)
    digest, size, head = hashlib.sha256(), 0, b""
    try:
        with partial.open("xb") as out:
            async for chunk in chunks:
                size += len(chunk)
                if size > most:
                    raise AppError(413, "FILE_TOO_LARGE", f"A file can have at most {most >> 20} MB.")
                if len(head) < 32:
                    head += chunk[:32]
                digest.update(chunk)
                await asyncio.to_thread(out.write, chunk)
        kind = detect(head, kinds)
        if kind is None:
            raise AppError(415, "FILE_TYPE_REFUSED", "This type of file is not accepted.")
        key = f"{folder}/{secrets.token_hex(16)}.{kind[1]}"
        await asyncio.to_thread(partial.rename, path_of(key))
    finally:
        partial.unlink(missing_ok=True)
    return Stored(key, kind[0], kind[1], size, digest.digest())


def remove(key: str) -> None:
    path_of(key).unlink(missing_ok=True)
