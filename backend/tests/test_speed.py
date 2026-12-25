"""Every list and dashboard stays quick with years of work in the database, measured through the API."""

import asyncio
import os
import time
from collections.abc import Iterator

import psycopg
import pytest
from alembic import command
from conftest import APP, OWNER, PASSWORD, Browser, World, alembic_config, new_database

NAME = "corbel_load"
# Seconds a page may take on a developer's machine. The usual time is far below this.
LIMIT = 0.8

# 2 000 clients, 60 employees, 600 projects, 36 000 tasks, 60 000 building parts, 6 000 requests, 12 000 appointments,
# 30 000 files, 120 000 notifications and 250 000 log lines.
FILL = """
SET session_replication_role = replica;
INSERT INTO users (id, role_id, email, full_name, email_verified_at, created_at) OVERRIDING SYSTEM VALUE
  SELECT n, (SELECT id FROM roles WHERE code = CASE WHEN n = 1 THEN 'ADMIN' WHEN n <= 13 THEN 'PROJECT_MANAGER' WHEN n <= 60 THEN 'EMPLOYEE' ELSE 'CLIENT' END),
    'person' || n || '@corbel.example', (ARRAY['Ana','Luc','Maude','Jean','Zoe','Omar','Lea','Paul'])[1 + n % 8] || ' ' || (ARRAY['Roy','Tran','Gagnon','Haddad','Cote','Singh','Martin'])[1 + n % 7] || ' ' || n,
    now(), now() - n % 900 * interval '1 day' FROM generate_series(1, 2060) n;
INSERT INTO employees (id, user_id, job_title, takes_appointments) OVERRIDING SYSTEM VALUE SELECT n, n, 'Builder', n <= 13 FROM generate_series(1, 60) n;
INSERT INTO clients (id, user_id) OVERRIDING SYSTEM VALUE SELECT n, 60 + n FROM generate_series(1, 2000) n;
INSERT INTO services (id, code, name_en, name_fr) OVERRIDING SYSTEM VALUE SELECT n, 'service-' || chr(96 + n), 'Service', 'Service' FROM generate_series(1, 8) n;
INSERT INTO appointment_types (id, code, name_en, name_fr, duration_minutes) OVERRIDING SYSTEM VALUE VALUES (1, 'visit', 'Visit', 'Visite', 60);
INSERT INTO availability_rules (weekday, starts, ends) SELECT d, '09:00', '17:00' FROM generate_series(1, 5) d;
INSERT INTO service_requests (id, reference, client_id, service_id, manager_id, contact_name, contact_email, location, description, status, created_at) OVERRIDING SYSTEM VALUE
  SELECT n, 'REQ-2024-' || lpad(n::text, 5, '0'), 1 + n % 2000, 1 + n % 8, 2 + n % 12, 'Ana Roy ' || n, 'ana' || n || '@corbel.example', 'Laval', 'A house with a garage.',
    (ARRAY['NEW','UNDER_REVIEW','INFO_REQUESTED','APPROVED','REJECTED','CONVERTED','CONVERTED','CANCELLED'])[1 + n % 8], now() - n % 900 * interval '1 day' FROM generate_series(1, 6000) n;
INSERT INTO request_status_history (request_id, to_status, created_at) SELECT id, status, created_at FROM service_requests;
INSERT INTO projects (id, reference, slug, client_id, service_id, title, category, location, status, budget, start_date, deadline, completed_on, progress_pct, is_public, summary_en, summary_fr, created_at) OVERRIDING SYSTEM VALUE
  SELECT n, 'PRJ-2024-' || lpad(n::text, 5, '0'), 'project-' || n, 1 + n % 2000, 1 + n % 8, 'House number ' || n, (ARRAY['house','townhouse','renovation','cottage'])[1 + n % 4], 'Laval',
    CASE WHEN n % 3 = 0 THEN 'COMPLETED' WHEN n % 3 = 1 THEN 'IN_PROGRESS' ELSE 'PLANNING' END, 500000, current_date - n % 700, current_date - n % 700 + 400,
    CASE WHEN n % 3 = 0 THEN current_date - n % 300 END, n % 100, n % 20 = 0, 'A house', 'Une maison', now() - n * interval '1 day' FROM generate_series(1, 600) n;
INSERT INTO project_members (project_id, employee_id, role) SELECT p, 2 + p % 12, 'MANAGER' FROM generate_series(1, 600) p;
INSERT INTO project_members (project_id, employee_id, role) SELECT p, 14 + (p + k * 7) % 47, 'MEMBER' FROM generate_series(1, 600) p, generate_series(1, 4) k;
INSERT INTO project_milestones (project_id, title, due_on) SELECT p, 'Stage ' || k, current_date - p % 700 + k * 90 FROM generate_series(1, 600) p, generate_series(1, 4) k;
INSERT INTO tasks (id, project_id, assignee_id, name, status, blocked_reason, start_date, deadline, completed_on, completion_pct, client_visible) OVERRIDING SYSTEM VALUE
  SELECT n, 1 + n % 600, 14 + n % 47, 'Pour slab ' || n, s, CASE WHEN s = 'BLOCKED' THEN 'Rain' END, d, d + 14, CASE WHEN s = 'COMPLETED' THEN d + 12 END, CASE WHEN s = 'COMPLETED' THEN 100 ELSE 30 END, n % 3 = 0
  FROM (SELECT n, (ARRAY['COMPLETED','COMPLETED','COMPLETED','TODO','IN_PROGRESS','COMPLETED','UNDER_REVIEW','BLOCKED'])[1 + n % 8] AS s, current_date - n % 700 + 60 AS d FROM generate_series(1, 36000) n) x;
INSERT INTO task_dependencies (predecessor_id, successor_id, project_id) SELECT n, n + 600, 1 + n % 600 FROM generate_series(1, 35400) n WHERE n % 2 = 0;
INSERT INTO building_models (id, project_id, name, file_key, is_current, released_to_client_at) OVERRIDING SYSTEM VALUE SELECT p, p, 'Model', 'models/' || p || '.glb', true, now() FROM generate_series(1, 60) p;
INSERT INTO building_components (id, model_id, project_id, element_key, name, category, level) OVERRIDING SYSTEM VALUE SELECT n, 1 + n % 60, 1 + n % 60, 'C-' || n, 'Column', 'column', n % 7 FROM generate_series(1, 60000) n;
INSERT INTO component_task_links (component_id, task_id, project_id)
  SELECT c.id, t.id, c.project_id FROM building_components c JOIN LATERAL (SELECT id FROM tasks WHERE project_id = c.project_id ORDER BY id OFFSET c.id % 40 LIMIT 1) t ON true;
INSERT INTO reservations (reference, client_id, appointment_type_id, host_employee_id, during, status)
  SELECT 'APT-2024-' || lpad(n::text, 5, '0'), 1 + n % 2000, 1, 2 + n % 12, tstzrange(at, at + interval '1 hour'), CASE WHEN at < now() THEN 'COMPLETED' WHEN n % 3 = 0 THEN 'PENDING' ELSE 'CONFIRMED' END
  FROM (SELECT n, date_trunc('day', now()) - interval '800 days' + (n / 12) * interval '20 hours' AS at FROM generate_series(1, 12000) n) x;
INSERT INTO complaints (id, reference, client_id, project_id, category, subject, description, status, assignee_id, created_at) OVERRIDING SYSTEM VALUE
  SELECT n, 'REM-2024-' || lpad(n::text, 5, '0'), 1 + n % 600, 1 + n % 600, 'REMARK', 'Door ' || n, 'It sticks.', (ARRAY['NEW','UNDER_REVIEW','IN_PROGRESS','RESOLVED','CLOSED'])[1 + n % 5], 2 + n % 12, now() - n % 900 * interval '1 day' FROM generate_series(1, 5000) n;
INSERT INTO complaint_status_history (complaint_id, to_status, created_at) SELECT id, status, created_at FROM complaints;
INSERT INTO documents (project_id, uploaded_by, category, title, original_name, storage_key, mime_type, size_bytes, sha256, released_to_client_at, created_at)
  SELECT 1 + n % 600, 2, (ARRAY['PLAN','DRAWING','PHOTOGRAPH','INVOICE'])[1 + n % 4], 'Plan ' || n, 'plan.pdf', 'load/' || n, 'application/pdf', 100000, sha256(n::text::bytea), CASE WHEN n % 2 = 0 THEN now() END, now() - n % 900 * interval '1 day' FROM generate_series(1, 30000) n;
INSERT INTO messages (author_id, project_id, body, created_at) SELECT 60 + n % 2000, 1 + n % 600, 'When do you start?', now() - n % 900 * interval '1 day' FROM generate_series(1, 20000) n;
INSERT INTO cost_entries (project_id, category, description, amount, incurred_on, recorded_by) SELECT 1 + n % 600, 'MATERIAL', 'Concrete', 1000, current_date - n % 700, 2 FROM generate_series(1, 30000) n;
INSERT INTO quotations (id, reference, request_id, status, created_by, issued_by, issued_at) OVERRIDING SYSTEM VALUE SELECT n, 'QUO-2024-' || lpad(n::text, 5, '0'), n, 'ISSUED', 2, 2, now() FROM generate_series(1, 4000) n;
INSERT INTO quotation_lines (quotation_id, position, description, quantity, unit, unit_price) SELECT q, k, 'Concrete', 10, 'm3', 215 FROM generate_series(1, 4000) q, generate_series(1, 8) k;
INSERT INTO cost_items (code, name, category, unit, unit_price, source, priced_on) SELECT 'ITEM-' || n, 'Concrete ' || n, 'MATERIAL', 'm3', 215, 'List', current_date FROM generate_series(1, 2000) n;
INSERT INTO notifications (user_id, kind, read_at, created_at) SELECT 1 + n % 2060, 'TASK_DUE', CASE WHEN n % 5 > 0 THEN now() END, now() - n % 900 * interval '1 day' FROM generate_series(1, 120000) n;
INSERT INTO activity_logs (user_id, action, entity_type, entity_id, created_at) SELECT 1 + n % 60, 'task.updated', 'task', 1 + n % 36000, now() - n * interval '3 minutes' FROM generate_series(1, 250000) n;
INSERT INTO contact_submissions (name, email, message) SELECT 'Zoe', 'zoe@corbel.example', 'Do you build saunas?' FROM generate_series(1, 5000) n;
"""

PLAN, TASK = "PRJ-2024-00001", "/tasks?status=TODO&status=IN_PROGRESS"
OFFICE = [
    "/analytics/overview", "/projects", "/projects?q=house number 55", "/projects?status=IN_PROGRESS&sort=-deadline", f"/projects/{PLAN}",
    f"/projects/{PLAN}/schedule", f"/projects/{PLAN}/files", f"/projects/{PLAN}/model", f"/projects/{PLAN}/messages",
    "/tasks", "/tasks?q=slab 3599", "/tasks?late=true", "/tasks?mine=true", f"{TASK}&sort=deadline&page_size=100", "/tasks/600",
    "/documents", "/documents?q=plan 299", "/complaints", "/complaints?status=NEW", "/reservations", "/reservations?waiting=true",
    "/models", "/notifications", "/notifications/unread", "/public/site", "/desk", "/search?q=house",
]  # fmt: skip
MANAGER = ["/requests", "/requests?q=ana roy 59", "/requests?status=NEW", "/requests/REQ-2024-00505", "/quotations", "/quotations/QUO-2024-00505", "/cost-items?q=concrete", "/clients", "/clients?q=tran", "/clients/2", "/employees", "/employees/20", f"/projects/{PLAN}/costs"]  # fmt: skip
ADMIN = ["/users", "/users?q=gagnon", "/activity", "/activity?page=200", "/enquiries", "/records/tasks", "/records/notifications?page=300", "/requests?unassigned=true"]  # fmt: skip
CLIENT = ["/portal/projects", f"/portal/projects/{PLAN}", "/portal/requests", "/portal/reservations", "/portal/complaints", "/portal/documents", "/portal/messages", f"/portal/projects/{PLAN}/model", "/notifications"]  # fmt: skip


@pytest.fixture
def large(loop: asyncio.AbstractEventLoop, monkeypatch: pytest.MonkeyPatch) -> Iterator[World]:
    """The application on a database of its own, full of records."""
    from app.core import config, db
    from app.core.security import _hasher
    from app.main import create_app

    new_database(NAME)
    command.upgrade(alembic_config(NAME), "head")
    with psycopg.connect(f"postgresql://{OWNER}/{NAME}", autocommit=True) as c:
        c.execute(FILL)
        c.execute("UPDATE users SET password_hash = %s WHERE id IN (1, 3, 20, 62)", (_hasher.hash(PASSWORD),))
        c.execute("VACUUM ANALYZE")
    caches = (config.get_settings, db.get_engine, db.get_sessionmaker)
    before = [cache() for cache in caches]
    monkeypatch.setenv("DATABASE_URL", f"postgresql+psycopg://{APP}/{NAME}")
    for cache in caches:
        cache.cache_clear()
    try:
        yield World(loop, create_app(), [])
    finally:
        loop.run_until_complete(db.get_engine().dispose())
        monkeypatch.undo()
        for cache in caches:
            cache.cache_clear()
        loop.run_until_complete(before[1].dispose())
        with psycopg.connect(f"postgresql://{OWNER}/postgres", autocommit=True) as c:
            c.execute(f"DROP DATABASE {NAME} WITH (FORCE)")


def test_pages_stay_quick_with_years_of_work(large: World) -> None:
    seen: list[tuple[float, str, str]] = []

    def visit(who: str, number: int, paths: list[str]) -> Browser:
        browser = large.visitor()
        assert browser.login(f"person{number}@corbel.example").status_code == 204
        for path in paths:
            times = []
            for _ in range(3):
                start = time.perf_counter()
                answer = browser.get(path)
                times.append(time.perf_counter() - start)
                assert answer.status_code == 200, f"{who} {path}: {answer.status_code} {answer.text[:300]}"
            seen.append((sorted(times)[1], who, path))
        return browser

    visit("administrator", 1, OFFICE + MANAGER + ADMIN)
    visit("manager", 3, OFFICE + MANAGER)
    visit("employee", 20, [p for p in OFFICE if PLAN not in p and p != "/tasks/600"])
    visit("client", 62, CLIENT)
    seen.sort(reverse=True)
    report = "\n".join(f"{seconds * 1000:6.0f} ms  {who:13} {path}" for seconds, who, path in seen)
    if os.environ.get("SHOW_SPEED"):
        print(f"\n{report}")
    assert seen[0][0] < LIMIT, report
