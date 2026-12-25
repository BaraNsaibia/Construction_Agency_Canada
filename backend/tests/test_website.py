"""What the website shows, and the records that fill a new database."""

import asyncio
from collections.abc import Iterator

import psycopg
import pytest
from alembic import command
from conftest import APP, OWNER, World, alembic_config, new_database

NAME = "corbel_seeded"


@pytest.fixture
def seeded(loop: asyncio.AbstractEventLoop, monkeypatch: pytest.MonkeyPatch) -> Iterator[World]:
    """The application on a database of its own, filled the way a demonstration is."""
    from app.core import config, db
    from app.main import create_app
    from app.seed import fill

    new_database(NAME)
    command.upgrade(alembic_config(NAME), "head")
    caches = (config.get_settings, db.get_engine, db.get_sessionmaker)
    before = [cache() for cache in caches]
    monkeypatch.setenv("DATABASE_URL", f"postgresql+psycopg://{APP}/{NAME}")
    for cache in caches:
        cache.cache_clear()
    try:
        assert loop.run_until_complete(fill("boss@corbel.example", "a long test phrase"))
        # A second run finds the records and leaves them alone.
        assert not loop.run_until_complete(fill("other@corbel.example", "a long test phrase"))
        yield World(loop, create_app(), [])
    finally:
        loop.run_until_complete(db.get_engine().dispose())
        monkeypatch.undo()
        for cache in caches:
            cache.cache_clear()
        loop.run_until_complete(before[1].dispose())
        with psycopg.connect(f"postgresql://{OWNER}/postgres", autocommit=True) as c:
            c.execute(f"DROP DATABASE {NAME} WITH (FORCE)")


def test_a_new_demonstration_has_a_complete_website_and_an_empty_inbox(seeded: World) -> None:
    site = seeded.visitor().get("/public/site").json()
    assert (site["company"]["name"], site["company"]["is_demonstration"], len(site["services"])) == ("Corbel", True, 8)
    assert [p["slug"] for p in site["projects"]][:2] == ["summit", "hillcrest"] and len(site["projects"]) == 6
    assert all(p["is_demonstration"] and p["summary_en"] and p["summary_fr"] for p in site["projects"])
    assert {p["slug"]: p["rating"]["stars"] for p in site["projects"] if p["rating"]} == {
        "lakeside": 5, "fieldstone": 5, "maple-row": 4, "orchard": 5,
    }  # fmt: skip
    assert len(site["hours"]) == 10
    browser = seeded.visitor()
    assert browser.login("other@corbel.example", "a long test phrase").status_code == 401
    assert browser.login("boss@corbel.example", "a long test phrase").status_code == 204
    assert browser.get("/inbox").json() == {"items": [], "page": 1, "page_size": 25, "total": 0, "waiting": 0}


def test_only_published_projects_and_ratings_are_shown(world: World) -> None:
    project = (
        "INSERT INTO projects (slug, title, category, location, status, is_public, summary_en, summary_fr, budget, archived_at) "
        "VALUES (%s, 'House', 'house', 'Laval', %s, %s, 'A', 'B', 515151, CASE WHEN %s THEN now() END) RETURNING id"
    )
    shown = world.sql(project, "shown", "COMPLETED", True, False)
    for slug, status, public, archived in (
        ("planned", "PLANNING", True, False), ("private", "IN_PROGRESS", False, False), ("old", "COMPLETED", True, True),
    ):  # fmt: skip
        world.sql(project, slug, status, public, archived)
    client = world.sql("INSERT INTO clients (user_id) VALUES (%s) RETURNING id", world.person("CLIENT").user_id)
    world.sql("UPDATE projects SET client_id = %s WHERE id = %s", client, shown)
    world.sql(
        "INSERT INTO project_ratings (project_id, client_id, stars, comment, language, may_publish, public_name) VALUES (%s, %s, 2, 'Slow', 'en', true, 'Ana')",
        shown,
        client,
    )
    site = world.visitor().get("/public/site")
    assert [p["slug"] for p in site.json()["projects"]] == ["shown"]
    assert "Slow" not in site.text and "515151" not in site.text
    world.sql("UPDATE project_ratings SET published_at = now() WHERE project_id = %s", shown)
    (seen,) = world.visitor().get("/public/site").json()["projects"]
    assert (seen["rating"]["stars"], seen["rating"]["name"]) == (2, "Ana")
    world.sql("UPDATE projects SET is_public = false WHERE id = %s", shown)


def test_the_company_shows_what_was_entered_for_it(world: World) -> None:
    before = world.sql("SELECT to_jsonb(c) FROM company_settings c")
    if before is None:
        world.sql(
            "INSERT INTO company_settings (name, email, phone, address) VALUES ('Own', 'own@corbel.example', '+1 514-555-0100', 'Laval')"
        )
    links, figures = (
        '[{"name": "Instagram", "url": "https://example.com/own"}]',
        '[{"value_en": "3", "label_en": "crews", "value_fr": "3", "label_fr": "équipes"}]',
    )
    world.sql("UPDATE company_settings SET social_links = %s, figures = %s", links, figures)
    company = world.visitor().get("/public/site").json()["company"]
    assert company["social_links"] == [{"name": "Instagram", "url": "https://example.com/own"}]
    assert company["figures"][0]["label_fr"] == "équipes"
    world.sql("DELETE FROM company_settings")
