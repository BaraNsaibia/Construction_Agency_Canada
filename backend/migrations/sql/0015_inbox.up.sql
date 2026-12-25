-- Quote requests are answered from one inbox, like the questions: each one waits until somebody marks it as handled.
ALTER TABLE service_requests ADD COLUMN handled_at timestamptz, ADD COLUMN handled_by bigint REFERENCES users;
COMMENT ON COLUMN service_requests.handled_at IS 'When an administrator marked the request as answered.';

-- Requests that were decided before there was an inbox do not wait for an answer.
UPDATE service_requests SET handled_at = updated_at WHERE status IN ('APPROVED', 'REJECTED', 'CONVERTED', 'CANCELLED');

CREATE INDEX service_requests_waiting ON service_requests (created_at DESC) WHERE handled_at IS NULL;
