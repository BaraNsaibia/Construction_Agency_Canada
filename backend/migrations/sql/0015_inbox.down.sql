DROP INDEX service_requests_waiting;
ALTER TABLE service_requests DROP COLUMN handled_at, DROP COLUMN handled_by;
