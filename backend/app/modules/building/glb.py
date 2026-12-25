"""Reads and writes GLB files. They carry shapes and names only: status, people and dates stay in the database."""

import json
import re
import struct
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

MAGIC, JSON_CHUNK, BINARY_CHUNK = b"glTF", 0x4E4F534A, 0x004E4942
MAX_JSON, MAX_PARTS = 40 * 1024 * 1024, 20_000
# What the viewer can read without further decoders.
_READABLE = ("KHR_materials_", "KHR_mesh_quantization", "KHR_texture_transform")
# Words in the names of parts, in both languages. The first that fits decides.
_WORDS = [
    ("electrical", r"electric|cable|light|lamp|switch|outlet|panelboard|electri|eclairage|luminaire|prise"),
    ("plumbing", r"pipe|plumb|drain|sanitar|toilet|sink|water|plomberie|tuyau|evier|lavabo"),
    ("ventilation", r"duct|vent|hvac|air|conduit|gaine"),
    ("foundation", r"foundation|footing|pile|fondation|semelle|pieu"),
    ("roof", r"roof|toit|toiture"),
    ("stair", r"stair|step|escalier|marche"),
    ("column", r"column|pillar|post|colonne|poteau"),
    ("beam", r"beam|joist|girder|lintel|poutre|solive|linteau"),
    ("door", r"door|gate|porte"),
    ("glazing", r"window|glass|glaz|curtain|fenetre|vitr"),
    ("balustrade", r"rail|balustr|garde-corps"),
    ("walls", r"wall|facade|brick|partition|mur|cloison|brique"),
    ("slab", r"slab|floor|deck|dalle|plancher"),
    ("fitout", r"furnit|chair|table|desk|cabinet|meuble|chaise|bureau"),
]
_LEVEL = re.compile(r"(?:^|[^a-z])(?:level|storey|story|floor|niveau|etage|lvl|l|n)[ _.-]?(-?\d{1,2})(?!\d)")


class BadModel(Exception):
    """The file cannot be used. The code says why."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


@dataclass
class Found:
    key: str
    name: str
    category: str
    level: int


@dataclass
class Inspection:
    parts: list[Found]
    unnamed: int = 0
    duplicates: list[str] = field(default_factory=list)
    guessed: int = 0
    level_names: dict[str, str] = field(default_factory=dict)


def _document(path: Path) -> dict[str, Any]:
    with path.open("rb") as file:
        head = file.read(20)
        if len(head) < 20 or head[:4] != MAGIC:
            raise BadModel("NOT_A_MODEL")
        version, length, size, kind = struct.unpack("<IIII", head[4:])
        if version != 2 or kind != JSON_CHUNK or length != path.stat().st_size or size > MAX_JSON:
            raise BadModel("NOT_A_MODEL")
        try:
            document = json.loads(file.read(size))
        except ValueError as error:
            raise BadModel("NOT_A_MODEL") from error
    if not isinstance(document, dict):
        raise BadModel("NOT_A_MODEL")
    return document


def _rows(document: dict[str, Any], name: str) -> list[dict[str, Any]]:
    rows = document.get(name, [])
    if not isinstance(rows, list) or not all(isinstance(r, dict) for r in rows):
        raise BadModel("NOT_A_MODEL")
    return rows


def plain(name: str) -> str:
    return unicodedata.normalize("NFD", name).encode("ascii", "ignore").decode().lower()


def guess(name: str) -> tuple[str, int]:
    """Kind and level from a name such as "Level 2 slab". Only a starting point for the person who checks the import."""
    words = plain(name)
    kind = next((kind for kind, pattern in _WORDS if re.search(rf"(?:^|[^a-z])(?:{pattern})", words)), "other")
    level = _LEVEL.search(words)
    return kind, int(level[1]) if level else (-1 if kind == "foundation" else 0)


def inspect(path: Path) -> Inspection:
    """Every separate part of the file. A part is a node with a key of its own, or else a named node with a shape."""
    document = _document(path)
    if any("uri" in row for name in ("buffers", "images") for row in _rows(document, name)):
        raise BadModel("LINKED_FILES")
    needed = document.get("extensionsRequired", [])
    if not all(isinstance(n, str) and n.startswith(_READABLE) for n in needed):
        raise BadModel("COMPRESSED")
    nodes, scenes = _rows(document, "nodes"), _rows(document, "scenes")
    start = document.get("scene", 0)
    if not isinstance(start, int) or not 0 <= start < len(scenes):
        raise BadModel("EMPTY")
    found, seen = Inspection([]), set[int]()
    extras = scenes[start].get("extras")
    names = extras.get("levels") if isinstance(extras, dict) else None
    if isinstance(names, dict):
        found.level_names = {str(k)[:4]: str(v)[:80] for k, v in list(names.items())[:200]}
    keys = set[str]()
    # Whether an ancestor is a part already: what hangs below it belongs to it.
    waiting = [(i, False) for i in reversed(scenes[start].get("nodes", []))]
    while waiting:
        index, inside = waiting.pop()
        if not isinstance(index, int) or not 0 <= index < len(nodes) or index in seen:
            raise BadModel("NOT_A_MODEL")
        seen.add(index)
        node = nodes[index]
        own = node.get("extras") if isinstance(node.get("extras"), dict) else {}
        name = str(node.get("name") or "").strip()[:200]
        key = str(own.get("key") or "").strip()[:200] or ("" if inside or "mesh" not in node else name)
        if key and key not in keys:
            keys.add(key)
            kind, level = guess(name)
            stated, at = own.get("category"), own.get("level")
            if isinstance(stated, str) and re.fullmatch(r"[a-z]{1,30}", stated):
                kind = stated
            else:
                found.guessed += 1
            if isinstance(at, int) and -99 <= at <= 999:
                level = at
            found.parts.append(Found(key, str(own.get("name") or name or key)[:160], kind, level))
            if len(found.parts) > MAX_PARTS:
                raise BadModel("TOO_MANY_PARTS")
        elif key:
            found.duplicates.append(key)
        elif "mesh" in node and not inside:
            found.unnamed += 1
        waiting.extend((child, inside or bool(key)) for child in reversed(node.get("children", [])))
    if not found.parts:
        raise BadModel("NO_NAMED_PARTS")
    return found


@dataclass
class Shape:
    """Triangles of one colour: positions and normals as float32, indices as uint32."""

    colour: tuple[float, float, float, float]
    positions: bytes
    normals: bytes
    indices: bytes
    low: list[float]
    high: list[float]


def write(path: Path, parts: Iterable[tuple[Found, list[Shape]]], level_names: dict[str, str]) -> None:
    binary, views, accessors, meshes, nodes = bytearray(), [], [], [], []
    materials: dict[tuple[float, float, float, float], int] = {}

    def add(data: bytes, target: int, component: int, count: int, kind: str, **limits: Any) -> int:
        views.append({"buffer": 0, "byteOffset": len(binary), "byteLength": len(data), "target": target})
        binary.extend(data)
        accessors.append(
            {"bufferView": len(views) - 1, "componentType": component, "count": count, "type": kind} | limits
        )
        return len(accessors) - 1

    for part, shapes in parts:
        primitives = []
        for s in shapes:
            points = len(s.positions) // 12
            primitives.append(
                {
                    "attributes": {
                        "POSITION": add(s.positions, 34962, 5126, points, "VEC3", min=s.low, max=s.high),
                        "NORMAL": add(s.normals, 34962, 5126, points, "VEC3"),
                    },
                    "indices": add(s.indices, 34963, 5125, len(s.indices) // 4, "SCALAR"),
                    "material": materials.setdefault(s.colour, len(materials)),
                }
            )
        meshes.append({"primitives": primitives})
        nodes.append(
            {
                "name": part.key,
                "mesh": len(meshes) - 1,
                "extras": {"key": part.key, "name": part.name, "category": part.category, "level": part.level},
            }
        )
    document = {
        "asset": {"version": "2.0", "generator": "Corbel"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes))), "extras": {"levels": level_names}}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": [
            {
                "pbrMetallicRoughness": {
                    "baseColorFactor": list(colour),
                    "metallicFactor": 0,
                    "roughnessFactor": 0.15 if colour[3] < 1 else 0.85,
                },
                "doubleSided": True,
            }
            | ({"alphaMode": "BLEND"} if colour[3] < 1 else {})
            for colour in materials
        ],
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": len(binary)}],
    }  # fmt: skip
    text = json.dumps(document, separators=(",", ":"), ensure_ascii=False).encode()
    text += b" " * (-len(text) % 4)
    path.write_bytes(
        struct.pack("<4sII", MAGIC, 2, 28 + len(text) + len(binary))
        + struct.pack("<II", len(text), JSON_CHUNK) + text
        + struct.pack("<II", len(binary), BINARY_CHUNK) + binary
    )  # fmt: skip
