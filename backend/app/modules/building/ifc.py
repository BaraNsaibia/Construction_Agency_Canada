"""Turns an IFC file into a GLB with one named part for each building element. Run as a program of its own, so that a
file that upsets the geometry engine cannot take the worker down: python -m app.modules.building.ifc source target"""

import math
import sys
from pathlib import Path
from typing import Any

import ifcopenshell
import ifcopenshell.geom
import ifcopenshell.util.element as elements
import ifcopenshell.util.unit as units
import numpy as np

from app.modules.building.glb import MAX_PARTS, BadModel, Found, Shape, write

CLASSES = {
    "foundation": "Footing Pile DeepFoundation",
    "slab": "Slab",
    "column": "Column",
    "beam": "Beam Member",
    "glazing": "CurtainWall Window Plate",
    "walls": "Wall",
    "door": "Door",
    "roof": "Roof",
    "stair": "Stair StairFlight Ramp RampFlight",
    "balustrade": "Railing",
    "fitout": "FurnishingElement Covering",
    "plumbing": "PipeSegment PipeFitting SanitaryTerminal WasteTerminal StackTerminal Valve Pump Tank "
    "FireSuppressionTerminal",
    "electrical": "CableSegment CableFitting CableCarrierSegment CableCarrierFitting LightFixture Lamp Outlet "
    "SwitchingDevice ElectricDistributionBoard ElectricAppliance Transformer JunctionBox",
    "ventilation": "DuctSegment DuctFitting AirTerminal Fan UnitaryEquipment",
    "solar": "SolarDevice",
    "site": "GeographicElement CivilElement",
}
KINDS = [(f"Ifc{name}", kind) for kind, names in CLASSES.items() for name in names.split()]
# Made of smaller elements that nobody plans one by one.
WHOLE = ("IfcCurtainWall", "IfcStair", "IfcRoof", "IfcRamp", "IfcElementAssembly")
# A ground floor is rarely drawn exactly at zero. In metres.
GROUND = 0.75


def _known(schema: Any, name: str) -> bool:
    try:
        schema.declaration_by_name(name)
    except RuntimeError:
        return False
    return True


def _kind(element: Any, kinds: list[tuple[str, str]]) -> str:
    if element.is_a("IfcSlab"):
        return {"ROOF": "roof", "BASESLAB": "foundation"}.get(getattr(element, "PredefinedType", None) or "", "slab")
    kind = next((kind for name, kind in kinds if element.is_a(name)), None)
    # IFC 2x3 has one class for pipes, ducts and cables. The type of the element tells them apart.
    kindred = elements.get_type(element) if kind is None else None
    return kind or dict(KINDS).get(kindred.is_a().removesuffix("Type") if kindred else "", "other")


def _whole(element: Any) -> Any:
    parent = elements.get_aggregate(element)
    while parent is not None and parent.is_a("IfcElement"):
        if parent.is_a() in WHOLE:
            element = parent
        parent = elements.get_aggregate(parent)
    return element


def _storeys(file: Any) -> tuple[dict[int, int], list[tuple[float, int]], dict[str, str]]:
    """Level number of every storey, the heights of the levels, and their names."""
    metre = units.calculate_unit_scale(file)
    rows = sorted(((s.Elevation or 0) * metre, s.id(), s.Name) for s in file.by_type("IfcBuildingStorey"))
    ground = max((i for i, row in enumerate(rows) if row[0] <= GROUND), default=0)
    return (
        {key: i - ground for i, (_, key, _) in enumerate(rows)},
        [(height, i - ground) for i, (height, _, _) in enumerate(rows)],
        {str(i - ground): name[:80] for i, (_, _, name) in enumerate(rows) if name},
    )


def _shapes(geometry: Any, shift: np.ndarray) -> list[Shape]:
    points = np.array(geometry.verts, dtype=np.float64).reshape(-1, 3)
    faces = np.array(geometry.faces, dtype=np.int64).reshape(-1, 3)
    normals = np.array(geometry.normals, dtype=np.float32).reshape(-1, 3)
    if not len(points) or not len(faces):
        return []
    if len(normals) != len(points):
        points, faces = points[faces.ravel()], np.arange(faces.size).reshape(-1, 3)
        flat = np.cross(points[1::3] - points[0::3], points[2::3] - points[0::3])
        flat /= np.maximum(np.linalg.norm(flat, axis=1, keepdims=True), 1e-12)
        normals = np.repeat(flat, 3, axis=0).astype(np.float32)
    # IFC points up along z, GLB along y.
    points = (points - shift)[:, [0, 2, 1]] * (1, 1, -1)
    normals = normals[:, [0, 2, 1]] * np.array((1, 1, -1), dtype=np.float32)
    colours = []
    for material in geometry.materials:
        clear = float(material.transparency)
        red, green, blue = (round(float(c), 3) for c in material.diffuse.components)
        colours.append((red, green, blue, 1.0 if math.isnan(clear) else round(1 - clear, 2)))
    own = np.array(geometry.material_ids, dtype=np.int64)
    made = []
    for index in np.unique(own) if len(own) == len(faces) else (-1,):
        chosen = faces[own == index] if len(own) == len(faces) else faces
        used, local = np.unique(chosen, return_inverse=True)
        at = points[used].astype("<f4")
        colour = colours[index] if 0 <= index < len(colours) else (0.7, 0.7, 0.7, 1.0)
        made.append(
            Shape(
                colour, at.tobytes(), normals[used].astype("<f4").tobytes(), local.ravel().astype("<u4").tobytes(),
                [float(v) for v in at.min(0)], [float(v) for v in at.max(0)],
            )
        )  # fmt: skip
    return made


def convert(source: Path, target: Path) -> None:
    try:
        file = ifcopenshell.open(str(source))
    except Exception as error:  # the library raises whatever its parser meets
        raise BadModel("NOT_AN_IFC") from error
    schema = ifcopenshell.schema_by_name(file.schema_identifier)
    kinds = [(name, kind) for name, kind in KINDS if _known(schema, name)]
    wanted = [e for e in file.by_type("IfcElement") if not e.is_a("IfcFeatureElement") and e.Representation]
    if not wanted:
        raise BadModel("EMPTY")
    level_of, heights, names = _storeys(file)
    settings = ifcopenshell.geom.settings()
    settings.set("use-world-coords", True)
    settings.set("weld-vertices", False)
    shapes = ifcopenshell.geom.iterator(settings, file, 2, include=wanted)
    if not shapes.initialize():
        raise BadModel("EMPTY")
    shift: np.ndarray | None = None
    parts: dict[str, tuple[Found, list[Shape]]] = {}
    while True:
        shape = shapes.get()
        element = _whole(file.by_guid(shape.guid))
        points = np.array(shape.geometry.verts, dtype=np.float64).reshape(-1, 3)
        if len(points):
            if shift is None:
                # Survey coordinates are too large for a graphics card. The model moves near the origin.
                middle = points.mean(0)
                shift = np.array((*middle[:2], 0.0)) if np.abs(middle[:2]).max() > 1000 else np.zeros(3)
            if element.GlobalId not in parts:
                storey = elements.get_container(element)
                level = level_of.get(storey.id()) if storey is not None else None
                if level is None:
                    level = max((n for height, n in heights if height <= points[:, 2].min() + 0.5), default=0)
                name = (element.Name or element.is_a().removeprefix("Ifc"))[:160]
                parts[element.GlobalId] = (Found(element.GlobalId, name, _kind(element, kinds), level), [])
                if len(parts) > MAX_PARTS:
                    raise BadModel("TOO_MANY_PARTS")
            parts[element.GlobalId][1].extend(_shapes(shape.geometry, shift))
        if not shapes.next():
            break
    drawn = [(part, found) for part, found in parts.values() if found]
    if not drawn:
        raise BadModel("EMPTY")
    write(target, drawn, names)


if __name__ == "__main__":
    try:
        convert(Path(sys.argv[1]), Path(sys.argv[2]))
    except BadModel as problem:
        print(problem.code)
        sys.exit(3)
