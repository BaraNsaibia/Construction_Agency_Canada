"""Ratings by clients: who may give one, who reads it, and what it takes to appear on the website."""

import pytest
from conftest import Person, World, error

GOOD = {"stars": 5, "comment": "Dry, warm and on time.", "language": "en", "may_publish": True, "public_name": "Ana R."}


def on_website(world: World, reference: str) -> str:
    slug = reference.lower()
    world.sql(
        "UPDATE projects SET is_public = true, slug = %s, summary_en = 'A', summary_fr = 'A' WHERE reference = %s",
        slug,
        reference,
    )
    return slug


def shown(world: World, slug: str) -> dict | None:
    projects = world.visitor().get("/public/site").json()["projects"]
    return next(p["rating"] for p in projects if p["slug"] == slug)


def rate(person: Person, reference: str, **changes: object) -> int:
    answer = person.signed_in().call("PUT", f"/portal/projects/{reference}/rating", json=GOOD | changes)
    return answer.status_code


def test_a_client_rates_only_their_own_project(world: World) -> None:
    client, stranger = world.person("CLIENT"), world.person("CLIENT")
    project = world.project(client)
    path = f"/portal/projects/{project}/rating"
    assert rate(stranger, project) == 404 == stranger.signed_in().call("DELETE", path).status_code
    browser = client.signed_in()
    assert browser.get("/portal/projects").json()[0]["stars"] is None
    for bad in ({"stars": 0}, {"stars": 6}, {"stars": 4.5}, {"public_name": None}, {"public_name": "A\nB"}, {"x": 1}):
        assert browser.call("PUT", path, json=GOOD | bad).status_code == 422, bad
    assert rate(client, project) == 204 == rate(client, project, stars=4)
    seen = browser.get(f"/portal/projects/{project}").json()["rating"]
    assert (seen["stars"], seen["is_published"]) == (4, False)
    assert browser.get("/portal/projects").json()[0]["stars"] == 4
    assert world.sql("SELECT count(*) FROM project_ratings r JOIN projects p ON p.id = r.project_id WHERE p.reference = %s", project) == 1  # fmt: skip
    assert browser.call("DELETE", path).status_code == 204 and browser.call("DELETE", path).status_code == 404


@pytest.mark.parametrize(("status", "allowed"), [("PLANNING", False), ("CANCELLED", False), ("ON_HOLD", True)])
def test_there_is_nothing_to_rate_before_work_begins(world: World, status: str, allowed: bool) -> None:
    client = world.person("CLIENT")
    project = world.project(client)
    world.sql("UPDATE projects SET status = %s WHERE reference = %s", status, project)
    assert client.signed_in().get(f"/portal/projects/{project}").json()["can_rate"] == allowed
    assert rate(client, project) == (204 if allowed else 409)


def test_a_rating_reaches_the_website_only_with_consent_and_after_reading(world: World) -> None:
    client, admin = world.person("CLIENT"), world.person("ADMIN").signed_in()
    project = world.project(client)

    def rating() -> dict:
        return admin.get(f"/projects/{project}").json()["rating"]

    def publish(step: str = "publish"):
        return admin.post(f"/ratings/{rating()['id']}/{step}?version={rating()['version']}")

    rate(client, project, may_publish=False)
    assert rating()["public_name"] is None and error(publish()) == "NO_CONSENT"
    rate(client, project)
    assert error(publish()) == "PROJECT_NOT_PUBLIC"
    slug = on_website(world, project)
    assert shown(world, slug) is None
    assert error(admin.post(f"/ratings/{rating()['id']}/publish?version=1")) == "CHANGED_MEANWHILE"
    assert publish().status_code == 204
    public = shown(world, slug)
    assert public and (public["name"], public["stars"]) == ("Ana R.", 5)
    # Nothing else about the client leaves the building.
    assert client.email not in world.visitor().get("/public/site").text
    assert [s for s, _ in world.emails(client.email)][-1] == "Your rating of Test project is on our website"
    # New words have not been read yet, so they are not shown.
    rate(client, project, comment="See evil.example")
    assert shown(world, slug) is None and rating()["published_at"] is None
    publish()
    assert shown(world, slug) and publish("withhold").status_code == 204
    assert shown(world, slug) is None
    publish()
    # Consent taken back.
    rate(client, project, may_publish=False)
    assert shown(world, slug) is None


def test_managers_read_the_ratings_of_their_projects(world: World) -> None:
    client, manager, member = world.person("CLIENT"), world.person("PROJECT_MANAGER"), world.person("EMPLOYEE")
    project, elsewhere = world.project(client, manager, member), world.project(client)
    rate(client, project, stars=2, comment="Too much dust")
    rate(client, elsewhere, stars=5)
    team = manager.signed_in()
    (seen,) = team.get("/ratings").json()["items"]
    assert (seen["project_reference"], seen["stars"], seen["project_is_public"]) == (project, 2, False)
    assert team.get("/ratings/summary").json() == {
        "count": 1,
        "average": 2.0,
        "by_stars": [0, 1, 0, 0, 0],
        "waiting": 1,
    }
    assert team.post(f"/ratings/{seen['id']}/publish?version=1").status_code == 403
    assert team.get("/notifications").json()["items"][0]["kind"] == "NEW_RATING"
    # The email names the stars and leaves the words behind the sign-in.
    subject, body = world.emails(manager.email)[-1]
    assert "2 out of 5" in subject and "dust" not in body
    assert member.signed_in().get(f"/projects/{project}").json()["rating"] is None
    admin = world.person("ADMIN").signed_in()
    found = admin.get("/ratings", params={"q": "too much dust", "stars": 2, "state": "waiting"}).json()
    assert (
        found["total"] == 1 and admin.get("/ratings", params={"q": "dust", "state": "published"}).json()["total"] == 0
    )
    assert admin.get("/ratings/summary").json()["count"] >= 2


def test_a_rated_project_keeps_its_client(world: World) -> None:
    client, other, admin = world.person("CLIENT"), world.person("CLIENT"), world.person("ADMIN").signed_in()
    project = world.project(client)
    rate(client, project)
    data = {"title": "T", "category": "house", "location": "L", "client_id": other.profile_id, "version": 1}
    assert error(admin.patch(f"/projects/{project}", data)) == "CLIENT_HAS_RECORDS"
    admin.post(f"/projects/{project}/archive?version=1")
    erase = admin.post(f"/projects/{project}/delete", {"reference": project, "version": 2})
    assert error(erase) == "PROJECT_HAS_RECORDS" and "rating" in erase.json()["error"]["message"]


def test_a_rating_of_a_sample_project_is_shown_as_a_sample(world: World) -> None:
    client, admin = world.person("CLIENT"), world.person("ADMIN").signed_in()
    project = world.project(client)
    world.sql("UPDATE projects SET is_demonstration = true WHERE reference = %s", project)
    slug = on_website(world, project)
    assert rate(client, project) == 204
    seen = admin.get(f"/projects/{project}").json()["rating"]
    assert admin.call("POST", f"/ratings/{seen['id']}/publish?version={seen['version']}").status_code == 204
    rating = shown(world, slug)
    assert rating is not None and rating["is_demonstration"]
