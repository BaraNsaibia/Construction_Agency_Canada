CREATE TABLE ai_conversations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users,
  agent text NOT NULL CHECK (agent IN ('assistant', 'project', 'support', 'scheduling', 'estimation', 'intelligence')),
  title text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_conversations_user ON ai_conversations (user_id, id DESC);

CREATE TABLE ai_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversation_id bigint NOT NULL REFERENCES ai_conversations ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content jsonb NOT NULL,
  model text,
  input_tokens integer,
  output_tokens integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_messages_conversation ON ai_messages (conversation_id, id);

CREATE TABLE ai_action_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversation_id bigint REFERENCES ai_conversations,
  acting_user_id bigint NOT NULL REFERENCES users,
  agent text NOT NULL,
  tool text NOT NULL,
  risk text NOT NULL CHECK (risk IN ('READ', 'ROUTINE', 'APPROVAL')),
  arguments jsonb NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('SUCCEEDED', 'FAILED', 'REFUSED', 'AWAITING_APPROVAL', 'REJECTED', 'EXPIRED')),
  result jsonb,
  error text,
  duration_ms integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (risk = 'APPROVAL' OR outcome NOT IN ('AWAITING_APPROVAL', 'REJECTED', 'EXPIRED'))
);
CREATE INDEX ai_action_logs_conversation ON ai_action_logs (conversation_id, id);
CREATE INDEX ai_action_logs_user ON ai_action_logs (acting_user_id, id DESC);

CREATE TABLE ai_approvals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  action_id bigint NOT NULL UNIQUE REFERENCES ai_action_logs,
  preview jsonb NOT NULL,
  expected_version integer,
  decision text NOT NULL DEFAULT 'PENDING' CHECK (decision IN ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED')),
  decided_by bigint REFERENCES users,
  decided_at timestamptz,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (decision NOT IN ('APPROVED', 'REJECTED') OR (decided_by IS NOT NULL AND decided_at IS NOT NULL))
);
CREATE INDEX ai_approvals_pending ON ai_approvals (created_at) WHERE decision = 'PENDING';
CREATE INDEX ai_approvals_decider ON ai_approvals (decided_by);

-- Only an administrator can decide, whatever the calling code believes.
CREATE FUNCTION check_approver() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.decision IN ('APPROVED', 'REJECTED') AND NOT EXISTS (
    SELECT 1 FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = NEW.decided_by AND r.code = 'ADMIN' AND u.is_active
  ) THEN
    RAISE EXCEPTION 'only an active administrator can decide' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ai_approvals_decider_role BEFORE INSERT OR UPDATE ON ai_approvals FOR EACH ROW EXECUTE FUNCTION check_approver();

CALL track_updates('ai_conversations', 'ai_action_logs', 'ai_approvals');
GRANT SELECT, INSERT, UPDATE ON ai_conversations, ai_action_logs, ai_approvals TO corbel_app;
GRANT SELECT, INSERT ON ai_messages TO corbel_app;
