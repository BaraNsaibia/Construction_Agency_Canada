"""The demonstration house. Days are counted from the day the database is filled, so the project always looks current."""

from typing import NamedTuple


class SeedTask(NamedTuple):
    name: str
    start: int
    end: int
    status: str
    percent: int
    parts: list[tuple[str, int, int]]  # category, first level, last level
    after: list[int]  # positions of earlier tasks in this list
    client_visible: bool = True
    priority: str = "NORMAL"
    hours: int | None = None  # what the supervisor or manager spends on it


# Level 0 is the ground floor, 1 the upper floor with the studio, 2 the attic and 3 the roof of the house.
TASKS = [
    SeedTask("Excavation and footings", -300, -272, "COMPLETED", 100, [("foundation", -1, -1)], [], hours=60),
    SeedTask(
        "Ground floor and garage slab", -271, -245, "COMPLETED", 100, [("slab", 0, 0), ("column", 0, 0)], [0], hours=70
    ),
    SeedTask("Timber frame, ground floor", -244, -215, "COMPLETED", 100, [("structure", 0, 0)], [1], hours=120),
    SeedTask(
        "Timber frame, upper floor and studio",
        -214,
        -180,
        "COMPLETED",
        100,
        [("slab", 1, 1), ("beam", 1, 1), ("structure", 1, 1)],
        [2],
        hours=130,
    ),
    SeedTask(
        "Attic floor and roof timbers",
        -179,
        -150,
        "COMPLETED",
        100,
        [("slab", 2, 2), ("structure", 2, 3)],
        [3],
        hours=110,
    ),
    SeedTask("Stairs", -178, -165, "COMPLETED", 100, [("stair", 0, 1)], [3], hours=30),
    SeedTask("Metal roof and entrance canopy", -149, -118, "COMPLETED", 100, [("roof", 0, 3)], [4], hours=80),
    SeedTask("Outside walls, ground floor", -117, -62, "COMPLETED", 100, [("walls", 0, 0)], [6], hours=110),
    SeedTask("Windows, ground floor and garage", -90, -58, "COMPLETED", 100, [("glazing", 0, 0)], [6], hours=40),
    SeedTask("Water and drainage, ground floor", -110, -75, "COMPLETED", 100, [("plumbing", 0, 0)], [6], hours=36),
    SeedTask("Electrical wiring, ground floor", -60, 20, "IN_PROGRESS", 70, [("electrical", 0, 0)], [6], hours=44),
    SeedTask("Outside walls, upper floor", -61, -6, "IN_PROGRESS", 70, [("walls", 1, 1)], [7], hours=90),
    SeedTask("Water and drainage, upper floors", -40, 18, "IN_PROGRESS", 45, [("plumbing", 1, 2)], [9], hours=40),
    SeedTask("Ventilation ducts", -35, 25, "IN_PROGRESS", 35, [("ventilation", 0, 2)], [6], hours=38),
    SeedTask("Windows, upper floors", -14, 24, "BLOCKED", 10, [("glazing", 1, 2)], [6], priority="HIGH", hours=40),
    SeedTask("Gable walls", -10, 40, "IN_PROGRESS", 20, [("walls", 2, 2)], [7], hours=50),
    SeedTask("Interior work, ground floor", -20, 55, "IN_PROGRESS", 20, [("fitout", 0, 0)], [8, 9], hours=120),
    SeedTask("Electrical wiring, upper floors", 21, 48, "TODO", 0, [("electrical", 1, 2)], [10], hours=46),
    SeedTask("Interior work, upper floors", 49, 90, "TODO", 0, [("fitout", 1, 2)], [12, 14, 17], hours=130),
    SeedTask("Front door, terrace doors and garage door", 25, 45, "TODO", 0, [("door", 0, 1)], [14], hours=24),
    SeedTask("Terrace guard", 46, 58, "TODO", 0, [("balustrade", 1, 1)], [19], hours=10),
    SeedTask("Garden and planting", 60, 100, "TODO", 0, [("planting", 0, 0)], [11], hours=50),
    SeedTask(
        "Confirm window delivery with the supplier",
        -8,
        4,
        "IN_PROGRESS",
        50,
        [],
        [],
        client_visible=False,
        priority="URGENT",
        hours=6,
    ),
    SeedTask("Final inspections and handover", 101, 120, "TODO", 0, [], [15, 16, 18, 20, 21], hours=24),
]

# title, day due, day reached
MILESTONES = [
    ("Ground broken", -300, -300),
    ("Frame and roof complete", -118, -115),
    ("House closed to the weather", 45, None),
    ("Handover", 120, None),
]
