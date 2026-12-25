"""The inbox stays quick with years of messages, measured through the API."""

import time

from conftest import World

# Seconds an answer may take on a developer's machine. The usual time is far below this.
LIMIT = 0.5


def test_the_inbox_stays_quick_with_years_of_messages(world: World) -> None:
    code = world.service()
    fill = "SELECT 'Ana Roy ' || n, 'ana' || n || '@corbel.example', 'A house with a garage.', now() - n * interval '1 hour', CASE WHEN n %% 9 > 0 THEN now() END"
    world.sql(
        f"INSERT INTO service_requests (contact_name, contact_email, description, created_at, handled_at, service_id, location) {fill}, (SELECT id FROM services WHERE code = '{code}'), 'Trois-Rivières' FROM generate_series(1, 10000) n"
    )
    world.sql(
        f"INSERT INTO contact_submissions (name, email, message, created_at, handled_at) {fill} FROM generate_series(1, 10000) n"
    )
    try:
        browser = world.person().signed_in()
        for path in (
            "/inbox",
            "/inbox?page=700",
            "/inbox?handled=false",
            "/inbox?q=ana roy 777",
            "/inbox?kind=REQUEST",
        ):
            times = []
            for _ in range(3):
                start = time.perf_counter()
                assert browser.get(path).json()["items"], path
                times.append(time.perf_counter() - start)
            assert sorted(times)[1] < LIMIT, (path, times)
    finally:
        world.sql("DELETE FROM service_requests WHERE location = 'Trois-Rivières'")
        world.sql("DELETE FROM contact_submissions WHERE name LIKE 'Ana Roy %%'")
