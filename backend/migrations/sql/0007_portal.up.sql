ALTER TABLE reservations ADD COLUMN message_to_client text CHECK (length(message_to_client) <= 1000);

CREATE TABLE complaint_status_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  complaint_id bigint NOT NULL REFERENCES complaints ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  changed_by bigint REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX complaint_status_history_complaint ON complaint_status_history (complaint_id, id);
CREATE TRIGGER complaint_status_history_fixed BEFORE UPDATE ON complaint_status_history FOR EACH ROW EXECUTE FUNCTION refuse_change();
GRANT SELECT, INSERT ON complaint_status_history TO corbel_app;

-- Open browsers are told that something changed, never what: they fetch it again through the normal checks.
-- PostgreSQL delivers this only when the transaction commits.
CREATE FUNCTION announce_notification() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('corbel_live', json_build_object('user', NEW.user_id, 'topic', NEW.entity_type)::text);
  RETURN NULL;
END $$;
CREATE TRIGGER notifications_live AFTER INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION announce_notification();
