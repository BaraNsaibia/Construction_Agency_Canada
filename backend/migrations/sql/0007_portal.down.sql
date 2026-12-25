DROP TRIGGER notifications_live ON notifications;
DROP FUNCTION announce_notification;
DROP TABLE complaint_status_history;
ALTER TABLE reservations DROP COLUMN message_to_client;
