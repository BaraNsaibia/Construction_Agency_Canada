-- Two people who edit one record: the second is told, instead of silently replacing the first.
-- Only the columns a person edits count, so progress worked out from the tasks does not get in the way.
CREATE FUNCTION next_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.version := OLD.version + 1;
  RETURN NEW;
END $$;
CREATE TRIGGER service_requests_version BEFORE UPDATE OF status, manager_id ON service_requests FOR EACH ROW EXECUTE FUNCTION next_version();
CREATE TRIGGER quotations_version BEFORE UPDATE OF status, is_preliminary, tax_rate, notes, valid_until ON quotations FOR EACH ROW EXECUTE FUNCTION next_version();
CREATE TRIGGER complaints_version BEFORE UPDATE OF status, assignee_id, category ON complaints FOR EACH ROW EXECUTE FUNCTION next_version();
CREATE TRIGGER reservations_version BEFORE UPDATE OF status, during, host_employee_id ON reservations FOR EACH ROW EXECUTE FUNCTION next_version();
CREATE TRIGGER tasks_version BEFORE UPDATE OF milestone_id, assignee_id, name, description, status, blocked_reason, priority, start_date, deadline, completion_pct, estimated_hours, weight, client_visible
  ON tasks FOR EACH ROW EXECUTE FUNCTION next_version();

-- The picture of a published project is one of the project's own files.
ALTER TABLE documents ADD CONSTRAINT documents_project_key UNIQUE (id, project_id);
ALTER TABLE projects ADD COLUMN cover_document_id bigint,
  ADD CONSTRAINT projects_cover FOREIGN KEY (cover_document_id, id) REFERENCES documents (id, project_id) ON DELETE SET NULL (cover_document_id);
CREATE INDEX projects_cover_document ON projects (cover_document_id) WHERE cover_document_id IS NOT NULL;
CREATE TRIGGER projects_version BEFORE UPDATE OF client_id, service_id, slug, title, category, location, description, summary_en, summary_fr, status, budget, start_date, deadline, progress_override_pct, is_public, cover_document_id, archived_at
  ON projects FOR EACH ROW EXECUTE FUNCTION next_version();

ALTER TABLE quotations ADD COLUMN answered_at timestamptz;

-- The deadline a notice was sent for. A new deadline earns a new notice.
ALTER TABLE tasks ADD COLUMN due_notice_for date, ADD COLUMN late_notice_for date;

-- Every open staff screen hears that a kind of record changed. As before, never which one or what it says.
CREATE FUNCTION announce_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('corbel_live', json_build_object('staff', true, 'topic', TG_TABLE_NAME)::text);
  RETURN NULL;
END $$;

-- The client of a project hears about the project itself. Statuses and dates move without a notification.
CREATE FUNCTION announce_to_client() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE changed jsonb := to_jsonb(coalesce(NEW, OLD)); reader bigint;
BEGIN
  SELECT c.user_id INTO reader FROM projects p JOIN clients c ON c.id = p.client_id
    WHERE p.id = (changed ->> CASE TG_TABLE_NAME WHEN 'projects' THEN 'id' ELSE 'project_id' END)::bigint;
  IF reader IS NOT NULL THEN
    PERFORM pg_notify('corbel_live', json_build_object('user', reader, 'topic', 'project')::text);
  END IF;
  RETURN NULL;
END $$;

DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['service_requests', 'quotations', 'projects', 'project_members', 'project_milestones', 'project_updates', 'tasks', 'task_dependencies', 'cost_entries',
    'reservations', 'complaints', 'messages', 'internal_notes', 'documents', 'contact_submissions', 'building_models', 'component_task_links', 'clients', 'employees', 'users'] LOOP
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH STATEMENT EXECUTE FUNCTION announce_change()', name || '_live', name);
  END LOOP;
  FOREACH name IN ARRAY ARRAY['projects', 'project_milestones', 'tasks'] LOOP
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION announce_to_client()', name || '_client_live', name);
  END LOOP;
END $$;

-- Staff search lists by a part of a name.
CREATE INDEX projects_title_search ON projects USING gin (title gin_trgm_ops);
CREATE INDEX tasks_name_search ON tasks USING gin (name gin_trgm_ops);
