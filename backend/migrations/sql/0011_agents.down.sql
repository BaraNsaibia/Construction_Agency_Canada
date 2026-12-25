DROP TRIGGER ai_approvals_live ON ai_approvals;
DROP TABLE ai_reports;

-- The older rules do not know these outcomes. An action nobody confirmed was never carried out.
UPDATE ai_action_logs SET outcome = 'REFUSED' WHERE outcome IN ('AWAITING_CONFIRMATION', 'DECLINED') OR (outcome = 'EXPIRED' AND risk <> 'APPROVAL');
ALTER TABLE ai_action_logs
  DROP CONSTRAINT ai_action_logs_expiry,
  DROP CONSTRAINT ai_action_logs_confirmation,
  DROP CONSTRAINT ai_action_logs_approval,
  DROP CONSTRAINT ai_action_logs_outcome_check,
  DROP COLUMN decided_at,
  DROP COLUMN summary,
  DROP COLUMN tool_use_id,
  ADD CONSTRAINT ai_action_logs_outcome_check CHECK (outcome IN ('SUCCEEDED', 'FAILED', 'REFUSED', 'AWAITING_APPROVAL', 'REJECTED', 'EXPIRED')),
  ADD CONSTRAINT ai_action_logs_check CHECK (risk = 'APPROVAL' OR outcome NOT IN ('AWAITING_APPROVAL', 'REJECTED', 'EXPIRED'));

DROP INDEX ai_messages_spending;
ALTER TABLE ai_messages DROP COLUMN problem, DROP COLUMN cached_tokens, ALTER COLUMN content TYPE jsonb USING content::jsonb;
ALTER TABLE ai_conversations DROP COLUMN busy_until;
