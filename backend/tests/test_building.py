"""The 3D model of a project: imports, parts, tasks, and what each person sees of them."""

import json
import struct
from pathlib import Path

import numpy as np
import pytest
from conftest import Browser, Person, World, error

from app.core import storage
from app.modules.building.glb import BadModel, Found, Shape, inspect, write
from app.modules.building.ifc import convert

TRIANGLE = Shape(
    (0.5, 0.5, 0.5, 1.0), struct.pack("<9f", 0, 0, 0, 1, 0, 0, 0, 1, 0), struct.pack("<9f", *(0, 0, 1) * 3),
    struct.pack("<3I", 0, 1, 2), [0.0, 0.0, 0.0], [1.0, 1.0, 0.0],
)  # fmt: skip


def glb(folder: Path, *parts: tuple[str, str, int]) -> bytes:
    """A small but complete model with one triangle for each part."""
    path = folder / "made.glb"
    write(path, [(Found(key, f"{kind} {key}", kind, level), [TRIANGLE]) for key, kind, level in parts], {"0": "Hall"})
    return path.read_bytes()


def raw(document: dict[str, object]) -> bytes:
    text = json.dumps(document).encode()
    text += b" " * (-len(text) % 4)
    return struct.pack("<4sIIII", b"glTF", 2, 20 + len(text), len(text), 0x4E4F534A) + text


def ifc(path: Path) -> bytes:
    """Two storeys with a slab, a wall, a pipe, and a stair made of two flights. In millimetres, with survey coordinates."""
    from ifcopenshell.api import run

    file = run("project.create_file", version="IFC4")
    project = run("root.create_entity", file, ifc_class="IfcProject", name="Test")
    run("unit.assign_unit", file, length={"is_metric": True, "raw": "MILLIMETERS"})
    model = run("context.add_context", file, context_type="Model")
    body = run(
        "context.add_context",
        file,
        context_type="Model",
        context_identifier="Body",
        target_view="MODEL_VIEW",
        parent=model,
    )
    building = run("root.create_entity", file, ifc_class="IfcBuilding", name="House")
    run("aggregate.assign_object", file, products=[building], relating_object=project)

    def storey(name: str, height: float) -> object:
        made = run("root.create_entity", file, ifc_class="IfcBuildingStorey", name=name)
        made.Elevation = height * 1000
        run("aggregate.assign_object", file, products=[made], relating_object=building)
        return made

    def box(kind: str, name: str, at: tuple[float, float, float], level: object = None, parent: object = None) -> None:
        made = run("root.create_entity", file, ifc_class=kind, name=name)
        matrix = np.eye(4)
        matrix[:3, 3] = (at[0] + 300_000, at[1] + 5_000_000, at[2])
        run("geometry.edit_object_placement", file, product=made, matrix=matrix)
        flat = file.createIfcAxis2Placement2D(file.createIfcCartesianPoint((0.0, 0.0)), None)
        base = file.createIfcAxis2Placement3D(file.createIfcCartesianPoint((0.0, 0.0, 0.0)), None, None)
        outline = file.createIfcRectangleProfileDef("AREA", None, flat, 1000.0, 1000.0)
        solid = file.createIfcExtrudedAreaSolid(outline, base, file.createIfcDirection((0.0, 0.0, 1.0)), 1000.0)
        shape = file.createIfcShapeRepresentation(body, "Body", "SweptSolid", [solid])
        run("geometry.assign_representation", file, product=made, representation=shape)
        if parent:
            run("aggregate.assign_object", file, products=[made], relating_object=parent)
        else:
            run("spatial.assign_container", file, products=[made], relating_structure=level)

    cellar, ground, upper = storey("Cellar", -3), storey("Ground", 0), storey("Upper", 3)
    box("IfcFooting", "Footing", (0, 0, -3), cellar)
    box("IfcSlab", "Slab", (0, 0, 0), ground)
    box("IfcWall", "Wall", (0, 2, 3), upper)
    box("IfcPipeSegment", "Pipe", (3, 0, 3), upper)
    stair = run("root.create_entity", file, ifc_class="IfcStair", name="Stair")
    run("spatial.assign_container", file, products=[stair], relating_structure=ground)
    for i in range(2):
        box("IfcStairFlight", f"Flight {i}", (5, i, 0), parent=stair)
    file.write(str(path))
    return path.read_bytes()


def send(browser: Browser, reference: str, data: bytes, name: str = "Test.glb") -> object:
    return browser.call("POST", f"/projects/{reference}/model/files", content=data, headers={"X-File-Name": name})


class Office:
    """A project with a manager, a member, a client, and a published model of three parts."""

    def __init__(self, world: World, folder: Path):
        self.world = world
        self.people: dict[str, Person] = {r: world.person(r) for r in ("PROJECT_MANAGER", "EMPLOYEE", "CLIENT")}
        self.manager, self.member, self.client = (p.signed_in() for p in self.people.values())
        self.reference = world.project(self.people["CLIENT"], self.people["PROJECT_MANAGER"], self.people["EMPLOYEE"])
        sent = send(
            self.manager, self.reference, glb(folder, ("S-1", "slab", 1), ("W-1", "walls", 1), ("PL-1", "plumbing", 1))
        )
        assert sent.status_code == 202 and sent.json() == {"revision": 1, "status": "READY"}, sent.text
        assert self.manager.post(self.path("/revisions/1/publish")).status_code == 204

    def path(self, rest: str = "") -> str:
        return f"/projects/{self.reference}/model{rest}"

    def task(self, name: str = "Pipes, level 1", **values: object) -> int:
        body = {"project": self.reference, "name": name, "assignee_id": self.people["EMPLOYEE"].profile_id} | values
        sent = self.manager.post("/tasks", body)
        assert sent.status_code == 201, sent.text
        return sent.json()["id"]

    def parts(self, browser: Browser | None = None) -> dict[str, dict]:
        return {c["key"]: c for c in (browser or self.manager).get(self.path()).json()["components"]}


@pytest.fixture
def office(world: World, tmp_path: Path) -> Office:
    return Office(world, tmp_path)


def test_parts_follow_their_tasks(office: Office) -> None:
    parts = office.parts()
    assert {p["status"] for p in parts.values()} == {"NOT_LINKED"}
    task = office.task()
    assert (
        office.manager.post(
            office.path("/links"), {"components": [parts["PL-1"]["id"], parts["W-1"]["id"]], "task_id": task}
        ).status_code
        == 204
    )
    assert {k: p["status"] for k, p in office.parts(office.member).items()} == {
        "S-1": "NOT_LINKED", "W-1": "NOT_STARTED", "PL-1": "NOT_STARTED",
    }  # fmt: skip

    version = office.member.get(f"/tasks/{task}").json()["version"]
    office.member.post(f"/tasks/{task}/status", {"status": "BLOCKED", "blocked_reason": "No pipes", "version": version})
    assert office.parts()["PL-1"]["status"] == "BLOCKED"
    version = office.member.get(f"/tasks/{task}").json()["version"]
    office.member.post(f"/tasks/{task}/status", {"status": "IN_PROGRESS", "completion_pct": 40, "version": version})
    version = office.manager.get(f"/tasks/{task}").json()["version"]
    assert office.parts()["PL-1"]["completion_pct"] == 40
    assert office.manager.post(f"/tasks/{task}/status", {"status": "COMPLETED", "version": version}).status_code == 204
    assert office.parts()["PL-1"]["status"] == "COMPLETED"
    detail = office.member.get(office.path(f"/components/{parts['PL-1']['id']}")).json()
    assert [t["name"] for t in detail["tasks"]] == ["Pipes, level 1"] and detail["completed_on"]

    row = next(r for r in office.member.get("/models").json() if r["reference"] == office.reference)
    assert row["counts"] == {"NOT_LINKED": 1, "COMPLETED": 2} and row["revision"] == 1

    office.manager.post(office.path("/links"), {"components": [parts["W-1"]["id"]], "task_id": task, "linked": False})
    assert office.parts()["W-1"]["status"] == "NOT_LINKED"


def test_a_new_revision_keeps_links_and_corrections(office: Office, tmp_path: Path) -> None:
    parts, task = office.parts(), office.task()
    office.manager.post(office.path("/links"), {"components": [p["id"] for p in parts.values()], "task_id": task})
    changed = {"components": [parts["PL-1"]["id"]], "name": "Riser", "level": 2}
    assert office.manager.patch(office.path("/components"), changed).status_code == 204
    office.manager.call("PUT", office.path("/release"), json={"released": True})

    sent = send(
        office.manager,
        office.reference,
        glb(tmp_path, ("S-1", "slab", 1), ("PL-1", "plumbing", 1), ("E-1", "electrical", 1)),
    )
    assert sent.json()["revision"] == 2
    # Nobody works with a draft before it is published.
    assert set(office.parts()) == {"S-1", "W-1", "PL-1"}
    assert office.member.get(office.path("?revision=2")).status_code == 404
    draft = office.manager.get(office.path("?revision=2")).json()
    assert draft["comparison"] == {"kept": 2, "added": 1, "removed": 1, "removed_with_tasks": ["walls W-1"]}
    assert [r["revision"] for r in draft["revisions"]] == [2, 1] and draft["level_names"] == {"0": "Hall"}

    assert office.manager.post(office.path("/revisions/2/publish")).status_code == 204
    after = office.parts()
    assert set(after) == {"S-1", "PL-1", "E-1"} and after["PL-1"]["task_ids"] == [task]
    assert (after["PL-1"]["name"], after["PL-1"]["level"]) == ("Riser", 2) and after["E-1"]["status"] == "NOT_LINKED"
    assert office.client.get(f"/portal{office.path()}").json()["revision"] == 2
    refused = office.manager.delete(office.path("/revisions/2"))
    assert refused.status_code == 409 and error(refused) == "MODEL_IS_CURRENT"
    old = storage.path_of(
        office.world.sql(
            "SELECT file_key FROM building_models m JOIN projects p ON p.id = m.project_id WHERE p.reference = %s AND revision = 1",
            office.reference,
        )
    )
    assert old.is_file()
    assert office.manager.delete(office.path("/revisions/1")).status_code == 204
    assert not old.exists()


def test_the_client_sees_released_models_without_team_matters(office: Office) -> None:
    path = f"/portal{office.path()}"
    assert error(office.client.get(path)) == "NO_MODEL"
    assert office.client.get(f"{path}/file").status_code == 404
    task = office.task(client_visible=False, deadline="2020-01-02", start_date="2020-01-01")
    office.manager.post(office.path("/links"), {"components": [office.parts()["W-1"]["id"]], "task_id": task})
    assert office.parts()["W-1"]["status"] == "DELAYED"
    assert office.manager.call("PUT", office.path("/release"), json={"released": True}).status_code == 204
    seen = office.client.get(path).json()
    wall = next(p for p in seen["parts"] if p["key"] == "W-1")
    assert wall == {
        "key": "W-1",
        "name": "walls W-1",
        "category": "walls",
        "level": 1,
        "status": "NOT_STARTED",
        "completion_pct": 0,
    }
    assert office.client.get(f"{path}/file").content[:4] == b"glTF"
    stranger = office.world.person("CLIENT").signed_in()
    assert stranger.get(path).status_code == stranger.get(f"{path}/file").status_code == 404
    office.manager.call("PUT", office.path("/release"), json={"released": False})
    assert office.client.get(path).status_code == 404


def test_only_the_people_who_run_the_project_change_its_model(office: Office, tmp_path: Path) -> None:
    part = office.parts()["S-1"]["id"]
    assert not office.member.get(office.path()).json()["can_manage"]
    assert office.member.get(office.path()).json()["revisions"] == []
    assert office.member.get(office.path("/revisions/1/file")).content[:4] == b"glTF"
    other = office.world.person("PROJECT_MANAGER").signed_in()
    for browser, status in ((office.member, 403), (other, 404)):
        assert send(browser, office.reference, glb(tmp_path, ("A", "slab", 0))).status_code == status
        assert browser.patch(office.path("/components"), {"components": [part], "name": "Mine"}).status_code == status
        assert browser.post(office.path("/links"), {"components": [part], "task_id": 1}).status_code == status
    assert other.get(office.path()).status_code == other.get(office.path("/revisions/1/file")).status_code == 404
    # Parts and tasks of another project are out of reach, also for a manager.
    elsewhere = office.world.project(manager=office.people["PROJECT_MANAGER"])
    foreign = office.manager.post("/tasks", {"project": elsewhere, "name": "Elsewhere"}).json()["id"]
    assert office.manager.post(office.path("/links"), {"components": [part], "task_id": foreign}).status_code == 404
    mine = office.task()
    assert (
        office.manager.post(f"/projects/{elsewhere}/model/links", {"components": [part], "task_id": mine}).status_code
        == 404
    )
    assert office.manager.get(f"/projects/{elsewhere}/model").json()["revision"] is None


@pytest.mark.parametrize(
    ("document", "code"),
    [
        ({"scenes": []}, "EMPTY"),
        ({"scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0}]}, "NO_NAMED_PARTS"),
        ({"scenes": [{"nodes": [0]}], "nodes": [{"children": [0]}]}, "NOT_A_MODEL"),
        ({"buffers": [{"uri": "http://example.com/a.bin"}]}, "LINKED_FILES"),
        ({"extensionsRequired": ["KHR_draco_mesh_compression"]}, "COMPRESSED"),
        ({"nodes": 3}, "NOT_A_MODEL"),
    ],
)
def test_models_that_cannot_be_used(office: Office, document: dict, code: str) -> None:
    sent = send(office.manager, office.reference, raw(document))
    assert (sent.status_code, error(sent)) == (422, f"MODEL_{code}")
    assert len(office.manager.get(office.path()).json()["revisions"]) == 1


def test_refused_files_leave_nothing_behind(office: Office) -> None:
    root = storage.path_of(".")
    before = {p for p in root.rglob("*") if p.is_file()}
    assert send(office.manager, office.reference, raw({"scenes": []})).status_code == 422
    assert error(send(office.manager, office.reference, b"%PDF-1.7 no model")) == "FILE_TYPE_REFUSED"
    assert {p for p in root.rglob("*") if p.is_file()} == before


def test_names_become_kinds_and_levels(tmp_path: Path) -> None:
    path = tmp_path / "named.glb"
    names = ["Level 2 slab", "Poteau étage 3", "Foundation pile 7", "Copper pipe L1", "Thing", "Thing"]
    path.write_bytes(raw({"scenes": [{"nodes": [0, 1, 2, 3, 4, 5]}], "nodes": [{"name": n, "mesh": 0} for n in names]}))
    found = inspect(path)
    assert [(p.category, p.level) for p in found.parts] == [
        ("slab", 2),
        ("column", 3),
        ("foundation", -1),
        ("plumbing", 1),
        ("other", 0),
    ]
    assert found.duplicates == ["Thing"] and found.guessed == 5
    path.write_bytes(b"glTF\x02\0\0\0")
    with pytest.raises(BadModel, match="NOT_A_MODEL"):
        inspect(path)


def test_an_ifc_file_becomes_parts(tmp_path: Path) -> None:
    ifc(tmp_path / "house.ifc")
    convert(tmp_path / "house.ifc", tmp_path / "house.glb")
    found = inspect(tmp_path / "house.glb")
    assert {(p.name, p.category, p.level) for p in found.parts} == {
        ("Footing", "foundation", -1), ("Slab", "slab", 0), ("Wall", "walls", 1), ("Pipe", "plumbing", 1), ("Stair", "stair", 0),
    }  # fmt: skip
    assert found.level_names == {"-1": "Cellar", "0": "Ground", "1": "Upper"} and not found.guessed
    data = (tmp_path / "house.glb").read_bytes()
    document = json.loads(data[20 : 20 + struct.unpack("<I", data[12:16])[0]])
    corners = [a for a in document["accessors"] if "max" in a]
    # Near the origin, in metres, with y up.
    assert max(max(map(abs, a["max"])) for a in corners) < 20 and max(a["max"][1] for a in corners) == pytest.approx(4)


def test_an_ifc_file_is_converted_by_the_worker(office: Office, tmp_path: Path) -> None:
    sent = send(office.manager, office.reference, ifc(tmp_path / "house.ifc"), "House.ifc")
    assert sent.json() == {"revision": 2, "status": "CONVERTING"}
    assert error(office.manager.post(office.path("/revisions/2/publish"))) == "MODEL_NOT_READY"
    office.world.run_jobs()
    draft = office.manager.get(office.path("?revision=2")).json()
    assert draft["revisions"][0]["status"] == "READY" and draft["revisions"][0]["report"]["parts"] == 5
    assert office.manager.post(office.path("/revisions/2/publish")).status_code == 204
    assert {c["category"] for c in office.parts().values()} == {"foundation", "slab", "walls", "plumbing", "stair"}

    broken = send(office.manager, office.reference, b"ISO-10303-21; nothing else", "Broken.ifc")
    assert broken.json()["status"] == "CONVERTING"
    office.world.run_jobs()
    row = office.manager.get(office.path()).json()["revisions"][0]
    assert (row["status"], row["report"]["problem"]) == ("FAILED", "NOT_AN_IFC")
