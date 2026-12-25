CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- Every row change to these tables refreshes updated_at.
CREATE PROCEDURE track_updates(VARIADIC names text[]) LANGUAGE plpgsql AS $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY names LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', name || '_updated', name);
  END LOOP;
END $$;

-- References such as REQ-2026-0042. One sequence per kind, so numbers are never reused.
CREATE FUNCTION next_reference(prefix text, counter regclass) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n text := nextval(counter)::text;
BEGIN
  RETURN prefix || '-' || to_char(now() AT TIME ZONE 'America/Toronto', 'YYYY') || '-' || lpad(n, greatest(4, length(n)), '0');
END $$;

CREATE TABLE roles (
  id smallint PRIMARY KEY,
  code text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO roles (id, code) VALUES (1, 'ADMIN'), (2, 'PROJECT_MANAGER'), (3, 'EMPLOYEE'), (4, 'CLIENT');

CREATE TABLE users (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  role_id smallint NOT NULL REFERENCES roles,
  email citext NOT NULL UNIQUE CHECK (length(email) <= 254 AND position('@' IN email) > 1),
  full_name text NOT NULL CHECK (length(btrim(full_name)) BETWEEN 1 AND 120),
  password_hash text CHECK (password_hash LIKE '$argon2id$%'),
  language text NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'fr')),
  email_verified_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  is_demonstration boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN users.password_hash IS 'Null until an invited employee chooses a password.';
CREATE INDEX users_role ON users (role_id);
CREATE INDEX users_name_search ON users USING gin (full_name gin_trgm_ops);

CREATE TABLE clients (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL UNIQUE REFERENCES users,
  company_name text CHECK (length(company_name) <= 160),
  phone text CHECK (length(phone) <= 30),
  address text CHECK (length(address) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE employees (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL UNIQUE REFERENCES users,
  job_title text NOT NULL CHECK (length(btrim(job_title)) BETWEEN 1 AND 120),
  phone text CHECK (length(phone) <= 30),
  skills text[] NOT NULL DEFAULT '{}',
  weekly_capacity_hours numeric(4, 1) NOT NULL DEFAULT 40 CHECK (weekly_capacity_hours BETWEEN 0 AND 80),
  takes_appointments boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- A client record belongs to a client account and an employee record to a staff account.
CREATE FUNCTION check_profile_role() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE is_client boolean;
BEGIN
  SELECT r.code = 'CLIENT' INTO is_client FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = NEW.user_id;
  IF is_client IS DISTINCT FROM (TG_TABLE_NAME = 'clients') THEN
    RAISE EXCEPTION 'account % cannot have a record in %', NEW.user_id, TG_TABLE_NAME USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER clients_role BEFORE INSERT OR UPDATE OF user_id ON clients FOR EACH ROW EXECUTE FUNCTION check_profile_role();
CREATE TRIGGER employees_role BEFORE INSERT OR UPDATE OF user_id ON employees FOR EACH ROW EXECUTE FUNCTION check_profile_role();

-- Staff may change between staff roles, but an account never crosses between client and staff.
CREATE FUNCTION check_role_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT code = 'CLIENT' FROM roles WHERE id = OLD.role_id) <> (SELECT code = 'CLIENT' FROM roles WHERE id = NEW.role_id) THEN
    RAISE EXCEPTION 'an account cannot change between client and staff' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER users_role_change BEFORE UPDATE OF role_id ON users FOR EACH ROW EXECUTE FUNCTION check_role_change();

CREATE TABLE sessions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  token_hash bytea NOT NULL UNIQUE CHECK (length(token_hash) = 32),
  ip inet,
  user_agent text CHECK (length(user_agent) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);
CREATE INDEX sessions_expiry ON sessions (expires_at);

CREATE TABLE auth_tokens (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('VERIFY_EMAIL', 'RESET_PASSWORD', 'INVITATION')),
  token_hash bytea NOT NULL UNIQUE CHECK (length(token_hash) = 32),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_tokens_user ON auth_tokens (user_id, purpose);

CREATE TABLE rate_limit_counters (
  key text NOT NULL,
  window_start timestamptz NOT NULL,
  hits integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (key, window_start)
);
CREATE INDEX rate_limit_age ON rate_limit_counters (window_start);

CREATE TABLE activity_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint REFERENCES users,
  action text NOT NULL CHECK (action ~ '^[a-z_]+\.[a-z_]+$'),
  entity_type text,
  entity_id bigint,
  changes jsonb NOT NULL DEFAULT '{}',
  ip inet,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_logs_entity ON activity_logs (entity_type, entity_id, id DESC);
CREATE INDEX activity_logs_user ON activity_logs (user_id, id DESC);

CREATE FUNCTION refuse_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER activity_logs_fixed BEFORE UPDATE OR DELETE ON activity_logs FOR EACH ROW EXECUTE FUNCTION refuse_change();

CREATE TABLE company_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  name text NOT NULL,
  email citext NOT NULL,
  phone text NOT NULL,
  address text NOT NULL,
  currency text NOT NULL DEFAULT 'CAD' CHECK (currency ~ '^[A-Z]{3}$'),
  time_zone text NOT NULL DEFAULT 'America/Toronto',
  social_links jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(social_links) = 'array'),
  is_demonstration boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CALL track_updates('users', 'clients', 'employees', 'company_settings');

GRANT USAGE ON SCHEMA public TO corbel_app;
GRANT SELECT ON roles TO corbel_app;
GRANT SELECT, INSERT, UPDATE ON users, clients, employees, company_settings TO corbel_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON sessions, auth_tokens, rate_limit_counters TO corbel_app;
GRANT SELECT, INSERT ON activity_logs TO corbel_app;
