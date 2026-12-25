CREATE SEQUENCE reservation_numbers;
CREATE SEQUENCE complaint_numbers;

CREATE TABLE appointment_types (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code text NOT NULL UNIQUE CHECK (code ~ '^[a-z][a-z-]*$'),
  name_en text NOT NULL,
  name_fr text NOT NULL,
  duration_minutes smallint NOT NULL CHECK (duration_minutes BETWEEN 15 AND 480),
  position smallint NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE availability_rules (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id bigint REFERENCES employees ON DELETE CASCADE,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  starts time NOT NULL,
  ends time NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends > starts),
  UNIQUE NULLS NOT DISTINCT (employee_id, weekday, starts)
);
COMMENT ON TABLE availability_rules IS 'Weekly hours in company time, ISO weekday. Null employee means the whole company.';

CREATE TABLE availability_exceptions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id bigint REFERENCES employees ON DELETE CASCADE,
  during tstzrange NOT NULL CHECK (NOT isempty(during) AND NOT lower_inf(during) AND NOT upper_inf(during)),
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE availability_exceptions IS 'Holidays and other closed periods. Null employee means the whole company.';
CREATE INDEX availability_exceptions_employee ON availability_exceptions (employee_id);
CREATE INDEX availability_exceptions_during ON availability_exceptions USING gist (during);

CREATE TABLE reservations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reference text NOT NULL UNIQUE DEFAULT next_reference('RES', 'reservation_numbers'),
  client_id bigint NOT NULL REFERENCES clients,
  appointment_type_id bigint NOT NULL REFERENCES appointment_types,
  host_employee_id bigint NOT NULL REFERENCES employees,
  project_id bigint,
  during tstzrange NOT NULL CHECK (NOT isempty(during) AND NOT lower_inf(during) AND NOT upper_inf(during) AND lower_inc(during) AND NOT upper_inc(during)),
  location text CHECK (length(location) <= 200),
  client_note text CHECK (length(client_note) <= 1000),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED')),
  cancellation_requested_at timestamptz,
  cancellation_reason text CHECK (length(cancellation_reason) <= 1000),
  rescheduled_from_id bigint UNIQUE REFERENCES reservations,
  is_demonstration boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (project_id, client_id) REFERENCES projects (id, client_id),
  -- Two live bookings can share neither the employee nor the client at the same time.
  CONSTRAINT reservations_host_free EXCLUDE USING gist (host_employee_id WITH =, during WITH &&) WHERE (status IN ('PENDING', 'CONFIRMED')),
  CONSTRAINT reservations_client_free EXCLUDE USING gist (client_id WITH =, during WITH &&) WHERE (status IN ('PENDING', 'CONFIRMED'))
);
CREATE INDEX reservations_client ON reservations (client_id, lower(during) DESC);
CREATE INDEX reservations_start ON reservations (lower(during));
CREATE INDEX reservations_type ON reservations (appointment_type_id);
CREATE INDEX reservations_project ON reservations (project_id, client_id);

CREATE TABLE complaints (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reference text NOT NULL UNIQUE DEFAULT next_reference('REM', 'complaint_numbers'),
  client_id bigint NOT NULL REFERENCES clients,
  project_id bigint,
  assignee_id bigint REFERENCES employees,
  category text NOT NULL CHECK (category IN ('REMARK', 'COMPLAINT', 'TECHNICAL_ISSUE', 'SERVICE_FEEDBACK', 'SUGGESTION', 'PROJECT_PROBLEM')),
  subject text NOT NULL CHECK (length(btrim(subject)) BETWEEN 1 AND 160),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 4000),
  status text NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'UNDER_REVIEW', 'IN_PROGRESS', 'RESOLVED', 'CLOSED')),
  is_demonstration boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- A client can only refer to a project of their own.
  FOREIGN KEY (project_id, client_id) REFERENCES projects (id, client_id)
);
CREATE INDEX complaints_client ON complaints (client_id, created_at DESC);
CREATE INDEX complaints_open ON complaints (status, created_at DESC);
CREATE INDEX complaints_assignee ON complaints (assignee_id);
CREATE INDEX complaints_project ON complaints (project_id, client_id);

-- Conversation with a client. Private remarks live in internal_notes, never here.
CREATE TABLE messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  author_id bigint NOT NULL REFERENCES users,
  project_id bigint REFERENCES projects,
  request_id bigint REFERENCES service_requests,
  complaint_id bigint REFERENCES complaints,
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT messages_one_subject CHECK (num_nonnulls(project_id, request_id, complaint_id) = 1)
);
CREATE INDEX messages_project ON messages (project_id, id) WHERE project_id IS NOT NULL;
CREATE INDEX messages_request ON messages (request_id, id) WHERE request_id IS NOT NULL;
CREATE INDEX messages_complaint ON messages (complaint_id, id) WHERE complaint_id IS NOT NULL;
CREATE INDEX messages_author ON messages (author_id);

CREATE TABLE internal_notes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  author_id bigint NOT NULL REFERENCES users,
  project_id bigint REFERENCES projects,
  request_id bigint REFERENCES service_requests,
  complaint_id bigint REFERENCES complaints,
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT internal_notes_one_subject CHECK (num_nonnulls(project_id, request_id, complaint_id) = 1)
);
COMMENT ON TABLE internal_notes IS 'Staff only. No client-facing query may read this table.';
CREATE INDEX internal_notes_project ON internal_notes (project_id, id) WHERE project_id IS NOT NULL;
CREATE INDEX internal_notes_request ON internal_notes (request_id, id) WHERE request_id IS NOT NULL;
CREATE INDEX internal_notes_complaint ON internal_notes (complaint_id, id) WHERE complaint_id IS NOT NULL;
CREATE INDEX internal_notes_author ON internal_notes (author_id);

CREATE FUNCTION refuse_client_author() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT r.code FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = NEW.author_id) = 'CLIENT' THEN
    RAISE EXCEPTION 'clients cannot write internal notes' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER internal_notes_staff_only BEFORE INSERT OR UPDATE OF author_id ON internal_notes FOR EACH ROW EXECUTE FUNCTION refuse_client_author();

CREATE TABLE project_updates (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id bigint NOT NULL REFERENCES projects ON DELETE CASCADE,
  author_id bigint NOT NULL REFERENCES users,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  body text NOT NULL CHECK (length(body) <= 4000),
  released_to_client_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX project_updates_project ON project_updates (project_id, id DESC);
CREATE INDEX project_updates_author ON project_updates (author_id);

CREATE TABLE notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  kind text NOT NULL,
  params jsonb NOT NULL DEFAULT '{}',
  entity_type text,
  entity_id bigint,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN notifications.kind IS 'Text is written in the reader''s language when shown.';
CREATE INDEX notifications_user ON notifications (user_id, id DESC);
CREATE INDEX notifications_unread ON notifications (user_id) WHERE read_at IS NULL;

CREATE TABLE documents (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id bigint REFERENCES projects,
  request_id bigint REFERENCES service_requests,
  complaint_id bigint REFERENCES complaints,
  task_id bigint REFERENCES tasks,
  uploaded_by bigint REFERENCES users,
  category text NOT NULL CHECK (category IN ('PLAN', 'DRAWING', 'CONTRACT', 'QUOTATION', 'INVOICE', 'PROGRESS_REPORT', 'INSPECTION', 'PHOTOGRAPH', 'ATTACHMENT')),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  original_name text NOT NULL CHECK (length(original_name) <= 255),
  storage_key text NOT NULL UNIQUE CHECK (storage_key ~ '^[a-z0-9/._-]+$' AND storage_key NOT LIKE '%..%'),
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  sha256 bytea NOT NULL CHECK (length(sha256) = 32),
  released_to_client_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT documents_one_owner CHECK (num_nonnulls(project_id, request_id, complaint_id, task_id) = 1)
);
CREATE INDEX documents_project ON documents (project_id, category) WHERE project_id IS NOT NULL;
CREATE INDEX documents_request ON documents (request_id) WHERE request_id IS NOT NULL;
CREATE INDEX documents_complaint ON documents (complaint_id) WHERE complaint_id IS NOT NULL;
CREATE INDEX documents_task ON documents (task_id) WHERE task_id IS NOT NULL;
CREATE INDEX documents_uploader ON documents (uploaded_by);

CREATE TABLE contact_submissions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  email citext NOT NULL CHECK (length(email) <= 254),
  phone text CHECK (length(phone) <= 30),
  message text NOT NULL CHECK (length(btrim(message)) BETWEEN 1 AND 4000),
  handled_at timestamptz,
  handled_by bigint REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contact_submissions_open ON contact_submissions (created_at DESC) WHERE handled_at IS NULL;

CALL track_updates('appointment_types', 'reservations', 'complaints', 'project_updates', 'documents');

GRANT USAGE ON SEQUENCE reservation_numbers, complaint_numbers TO corbel_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON appointment_types, availability_rules, availability_exceptions, reservations, complaints, project_updates, notifications, documents, contact_submissions TO corbel_app;
GRANT SELECT, INSERT ON messages, internal_notes TO corbel_app;
