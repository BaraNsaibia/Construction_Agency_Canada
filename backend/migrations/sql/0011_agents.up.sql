-- One answer at a time per conversation. The time is a limit, so a crash never blocks a conversation for good.
ALTER TABLE ai_conversations ADD COLUMN busy_until timestamptz;

-- json keeps the text exactly as it was. The model checks that earlier turns come back unchanged, and jsonb reorders keys.
ALTER TABLE ai_messages
  ALTER COLUMN content TYPE json USING content::json,
  ADD COLUMN cached_tokens integer,
  ADD COLUMN problem text;
COMMENT ON COLUMN ai_messages.problem IS 'Why there is no complete answer. Such a message is shown, but never sent back to the model.';
CREATE INDEX ai_messages_spending ON ai_messages (created_at) WHERE role = 'assistant';

-- A client confirms with a button what the assistant prepared. Until then nothing is sent.
ALTER TABLE ai_action_logs
  DROP CONSTRAINT ai_action_logs_outcome_check,
  DROP CONSTRAINT ai_action_logs_check,
  ADD COLUMN tool_use_id text,
  ADD COLUMN summary jsonb,
  ADD COLUMN decided_at timestamptz,
  ADD CONSTRAINT ai_action_logs_outcome_check CHECK (outcome IN
    ('SUCCEEDED', 'FAILED', 'REFUSED', 'AWAITING_APPROVAL', 'REJECTED', 'EXPIRED', 'AWAITING_CONFIRMATION', 'DECLINED')),
  ADD CONSTRAINT ai_action_logs_approval CHECK (risk = 'APPROVAL' OR outcome NOT IN ('AWAITING_APPROVAL', 'REJECTED')),
  ADD CONSTRAINT ai_action_logs_confirmation CHECK (risk = 'ROUTINE' OR outcome NOT IN ('AWAITING_CONFIRMATION', 'DECLINED')),
  ADD CONSTRAINT ai_action_logs_expiry CHECK (risk <> 'READ' OR outcome <> 'EXPIRED');
COMMENT ON COLUMN ai_action_logs.summary IS 'What the person was shown before deciding.';
COMMENT ON COLUMN ai_action_logs.decided_at IS 'When somebody confirmed, declined, approved or rejected it, or when it expired.';

-- The figures are computed by the application and never change afterwards. Only the commentary comes from the model.
CREATE TABLE ai_reports (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('project', 'estimation', 'business')),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  commentary text NOT NULL CHECK (length(commentary) <= 8000),
  figures jsonb NOT NULL,
  project_id bigint REFERENCES projects ON DELETE CASCADE,
  request_id bigint REFERENCES service_requests ON DELETE CASCADE,
  period_start date,
  period_end date,
  created_by bigint NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (period_end >= period_start)
);
CREATE INDEX ai_reports_author ON ai_reports (created_by, id DESC);
CREATE INDEX ai_reports_project ON ai_reports (project_id) WHERE project_id IS NOT NULL;
CREATE INDEX ai_reports_request ON ai_reports (request_id) WHERE request_id IS NOT NULL;
GRANT SELECT, INSERT ON ai_reports TO corbel_app;

DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['ai_approvals', 'ai_reports'] LOOP
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION announce_change()', name || '_live', name);
  END LOOP;
END $$;
