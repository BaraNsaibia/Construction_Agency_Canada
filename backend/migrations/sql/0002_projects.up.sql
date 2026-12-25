CREATE SEQUENCE request_numbers;
CREATE SEQUENCE project_numbers;
CREATE SEQUENCE quotation_numbers;

CREATE TABLE services (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code text NOT NULL UNIQUE CHECK (code ~ '^[a-z][a-z-]*$'),
  name_en text NOT NULL,
  name_fr text NOT NULL,
  summary_en text NOT NULL DEFAULT '',
  summary_fr text NOT NULL DEFAULT '',
  position smallint NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE service_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reference text NOT NULL UNIQUE DEFAULT next_reference('REQ', 'request_numbers'),
  client_id bigint REFERENCES clients,
  service_id bigint NOT NULL REFERENCES services,
  manager_id bigint REFERENCES employees,
  contact_name text NOT NULL CHECK (length(btrim(contact_name)) BETWEEN 1 AND 120),
  contact_email citext NOT NULL CHECK (length(contact_email) <= 254),
  contact_phone text CHECK (length(contact_phone) <= 30),
  construction_type text CHECK (length(construction_type) <= 120),
  location text NOT NULL CHECK (length(btrim(location)) BETWEEN 1 AND 200),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 4000),
  additional_requirements text CHECK (length(additional_requirements) <= 4000),
  estimated_budget numeric(12, 2) CHECK (estimated_budget >= 0),
  desired_start date,
  preferred_appointment timestamptz,
  status text NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'UNDER_REVIEW', 'INFO_REQUESTED', 'APPROVED', 'REJECTED', 'CONVERTED', 'CANCELLED')),
  is_demonstration boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN service_requests.client_id IS 'Null for website visitors, until they verify an account with the same address.';
CREATE INDEX service_requests_client ON service_requests (client_id, created_at DESC);
CREATE INDEX service_requests_open ON service_requests (status, created_at DESC);
CREATE INDEX service_requests_manager ON service_requests (manager_id);
CREATE INDEX service_requests_service ON service_requests (service_id);
CREATE INDEX service_requests_unclaimed ON service_requests (contact_email) WHERE client_id IS NULL;

CREATE TABLE request_status_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id bigint NOT NULL REFERENCES service_requests ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  message_to_client text CHECK (length(message_to_client) <= 4000),
  changed_by bigint REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX request_status_history_request ON request_status_history (request_id, id);
CREATE TRIGGER request_status_history_fixed BEFORE UPDATE ON request_status_history FOR EACH ROW EXECUTE FUNCTION refuse_change();

CREATE TABLE projects (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reference text NOT NULL UNIQUE DEFAULT next_reference('PRJ', 'project_numbers'),
  slug text UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  client_id bigint REFERENCES clients,
  source_request_id bigint UNIQUE REFERENCES service_requests,
  service_id bigint REFERENCES services,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  category text NOT NULL CHECK (category IN ('residential', 'commercial', 'renovation', 'civil')),
  location text NOT NULL CHECK (length(location) <= 200),
  description text NOT NULL DEFAULT '',
  summary_en text NOT NULL DEFAULT '',
  summary_fr text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'PLANNING' CHECK (status IN ('PLANNING', 'APPROVED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED')),
  budget numeric(14, 2) CHECK (budget >= 0),
  start_date date,
  deadline date,
  completed_on date,
  progress_pct numeric(5, 2) NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
  progress_override_pct numeric(5, 2) CHECK (progress_override_pct BETWEEN 0 AND 100),
  progress_override_reason text,
  is_public boolean NOT NULL DEFAULT false,
  is_demonstration boolean NOT NULL DEFAULT false,
  archived_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (deadline >= start_date),
  CHECK (NOT is_public OR slug IS NOT NULL),
  CHECK ((progress_override_pct IS NULL) = (progress_override_reason IS NULL)),
  UNIQUE (id, client_id)
);
COMMENT ON COLUMN projects.progress_pct IS 'Kept by recalculate_progress(). Never typed in by hand.';
CREATE INDEX projects_client ON projects (client_id);
CREATE INDEX projects_status ON projects (status, deadline) WHERE archived_at IS NULL;
CREATE INDEX projects_service ON projects (service_id);

CREATE TABLE project_members (
  project_id bigint NOT NULL REFERENCES projects ON DELETE CASCADE,
  employee_id bigint NOT NULL REFERENCES employees,
  role text NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('MANAGER', 'MEMBER')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, employee_id)
);
CREATE INDEX project_members_employee ON project_members (employee_id, role);

CREATE TABLE project_milestones (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id bigint NOT NULL REFERENCES projects ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  due_on date NOT NULL,
  reached_on date,
  client_visible boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, project_id)
);
CREATE INDEX project_milestones_project ON project_milestones (project_id, due_on);

CREATE TABLE tasks (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id bigint NOT NULL REFERENCES projects,
  milestone_id bigint,
  assignee_id bigint REFERENCES employees,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'TODO' CHECK (status IN ('TODO', 'IN_PROGRESS', 'UNDER_REVIEW', 'COMPLETED', 'BLOCKED')),
  blocked_reason text,
  priority text NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('LOW', 'NORMAL', 'HIGH', 'URGENT')),
  start_date date,
  deadline date,
  completed_on date,
  completion_pct smallint NOT NULL DEFAULT 0 CHECK (completion_pct BETWEEN 0 AND 100),
  estimated_hours numeric(7, 1) CHECK (estimated_hours >= 0),
  weight numeric(8, 2) CHECK (weight > 0),
  client_visible boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (deadline >= start_date),
  CHECK ((status = 'COMPLETED') = (completed_on IS NOT NULL)),
  CHECK (status <> 'COMPLETED' OR completion_pct = 100),
  UNIQUE (id, project_id),
  FOREIGN KEY (milestone_id, project_id) REFERENCES project_milestones (id, project_id) ON DELETE SET NULL (milestone_id)
);
COMMENT ON COLUMN tasks.weight IS 'Null means the planned duration in days decides how much the task counts.';
CREATE INDEX tasks_project ON tasks (project_id, status);
CREATE INDEX tasks_assignee ON tasks (assignee_id, deadline) WHERE status <> 'COMPLETED';
CREATE INDEX tasks_milestone ON tasks (milestone_id, project_id);
CREATE INDEX tasks_due ON tasks (deadline) WHERE status <> 'COMPLETED';

-- Both ends carry the project, so a dependency cannot cross projects.
CREATE TABLE task_dependencies (
  predecessor_id bigint NOT NULL,
  successor_id bigint NOT NULL,
  project_id bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (predecessor_id, successor_id),
  CHECK (predecessor_id <> successor_id),
  FOREIGN KEY (predecessor_id, project_id) REFERENCES tasks (id, project_id) ON DELETE CASCADE,
  FOREIGN KEY (successor_id, project_id) REFERENCES tasks (id, project_id) ON DELETE CASCADE
);
CREATE INDEX task_dependencies_successor ON task_dependencies (successor_id);

CREATE FUNCTION refuse_dependency_loop() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Two people linking tasks of one project at the same moment take turns.
  PERFORM pg_advisory_xact_lock(hashtextextended('task_dependencies', NEW.project_id));
  IF EXISTS (
    WITH RECURSIVE later AS (
      SELECT NEW.successor_id AS id
      UNION
      SELECT d.successor_id FROM task_dependencies d JOIN later ON d.predecessor_id = later.id
    )
    SELECT 1 FROM later WHERE id = NEW.predecessor_id
  ) THEN
    RAISE EXCEPTION 'task % already depends on task %', NEW.predecessor_id, NEW.successor_id USING ERRCODE = 'check_violation', CONSTRAINT = 'task_dependencies_no_loop';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER task_dependencies_no_loop BEFORE INSERT OR UPDATE ON task_dependencies FOR EACH ROW EXECUTE FUNCTION refuse_dependency_loop();

CREATE TABLE project_progress_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id bigint NOT NULL REFERENCES projects ON DELETE CASCADE,
  progress_pct numeric(5, 2) NOT NULL CHECK (progress_pct BETWEEN 0 AND 100),
  is_override boolean NOT NULL DEFAULT false,
  reason text,
  changed_by bigint REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT is_override OR reason IS NOT NULL)
);
CREATE INDEX project_progress_history_project ON project_progress_history (project_id, id DESC);
CREATE TRIGGER project_progress_history_fixed BEFORE UPDATE ON project_progress_history FOR EACH ROW EXECUTE FUNCTION refuse_change();

-- Weighted average of the project's tasks. Services call this in the transaction that changed a task.
CREATE FUNCTION recalculate_progress(project bigint, actor bigint) RETURNS numeric LANGUAGE plpgsql AS $$
DECLARE before numeric; after numeric; override numeric; why text;
BEGIN
  SELECT progress_pct, progress_override_pct, progress_override_reason INTO before, override, why FROM projects WHERE id = project FOR UPDATE;
  SELECT coalesce(round(sum(completion_pct * w) / nullif(sum(w), 0), 2), 0) INTO after
    FROM (SELECT completion_pct, coalesce(weight, greatest(1, deadline - start_date + 1), 1) AS w FROM tasks WHERE project_id = project) t;
  after := coalesce(override, after);
  IF after IS DISTINCT FROM before THEN
    UPDATE projects SET progress_pct = after WHERE id = project;
    INSERT INTO project_progress_history (project_id, progress_pct, is_override, reason, changed_by) VALUES (project, after, override IS NOT NULL, why, actor);
  END IF;
  RETURN after;
END $$;

CREATE TABLE cost_items (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  category text NOT NULL CHECK (category IN ('MATERIAL', 'LABOUR', 'EQUIPMENT', 'SUBCONTRACT')),
  unit text NOT NULL,
  unit_price numeric(12, 2) NOT NULL CHECK (unit_price >= 0),
  source text NOT NULL,
  priced_on date NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  is_demonstration boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE cost_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id bigint NOT NULL REFERENCES projects,
  task_id bigint,
  category text NOT NULL CHECK (category IN ('MATERIAL', 'LABOUR', 'EQUIPMENT', 'SUBCONTRACT', 'OTHER')),
  description text NOT NULL,
  amount numeric(12, 2) NOT NULL CHECK (amount <> 0),
  incurred_on date NOT NULL,
  recorded_by bigint NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (task_id, project_id) REFERENCES tasks (id, project_id) ON DELETE SET NULL (task_id)
);
CREATE INDEX cost_entries_project ON cost_entries (project_id, incurred_on);
CREATE INDEX cost_entries_task ON cost_entries (task_id, project_id);

CREATE TABLE quotations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reference text NOT NULL UNIQUE DEFAULT next_reference('QUO', 'quotation_numbers'),
  request_id bigint NOT NULL REFERENCES service_requests,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ISSUED', 'ACCEPTED', 'DECLINED', 'EXPIRED')),
  is_preliminary boolean NOT NULL DEFAULT true,
  tax_rate numeric(6, 5) NOT NULL DEFAULT 0 CHECK (tax_rate BETWEEN 0 AND 1),
  notes text,
  valid_until date,
  created_by bigint NOT NULL REFERENCES users,
  issued_by bigint REFERENCES users,
  issued_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status = 'DRAFT' OR (issued_at IS NOT NULL AND issued_by IS NOT NULL))
);
CREATE INDEX quotations_request ON quotations (request_id);

CREATE TABLE quotation_lines (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  quotation_id bigint NOT NULL REFERENCES quotations ON DELETE CASCADE,
  cost_item_id bigint REFERENCES cost_items,
  position smallint NOT NULL,
  description text NOT NULL,
  quantity numeric(12, 3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  unit_price numeric(12, 2) NOT NULL CHECK (unit_price >= 0),
  total numeric(14, 2) GENERATED ALWAYS AS (round(quantity * unit_price, 2)) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (quotation_id, position)
);
CREATE INDEX quotation_lines_cost_item ON quotation_lines (cost_item_id);

CALL track_updates('services', 'service_requests', 'projects', 'project_milestones', 'tasks', 'cost_items', 'cost_entries', 'quotations');

GRANT USAGE ON SEQUENCE request_numbers, project_numbers, quotation_numbers TO corbel_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON services, service_requests, projects, project_members, project_milestones, tasks, task_dependencies, cost_items, cost_entries, quotations, quotation_lines TO corbel_app;
GRANT SELECT, INSERT ON request_status_history, project_progress_history TO corbel_app;
