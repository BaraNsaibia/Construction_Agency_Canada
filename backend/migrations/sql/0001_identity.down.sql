DROP TABLE company_settings, activity_logs, rate_limit_counters, auth_tokens, sessions, employees, clients, users, roles;
DROP FUNCTION refuse_change, check_role_change, check_profile_role, next_reference, set_updated_at;
DROP PROCEDURE track_updates;
REVOKE USAGE ON SCHEMA public FROM corbel_app;
DROP EXTENSION pg_trgm;
DROP EXTENSION btree_gist;
DROP EXTENSION citext;
