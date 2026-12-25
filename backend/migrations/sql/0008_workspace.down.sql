DROP INDEX tasks_name_search, projects_title_search;
DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['projects', 'project_milestones', 'tasks'] LOOP
    EXECUTE format('DROP TRIGGER %I ON %I', name || '_client_live', name);
  END LOOP;
  FOREACH name IN ARRAY ARRAY['service_requests', 'quotations', 'projects', 'project_members', 'project_milestones', 'project_updates', 'tasks', 'task_dependencies', 'cost_entries',
    'reservations', 'complaints', 'messages', 'internal_notes', 'documents', 'contact_submissions', 'building_models', 'component_task_links', 'clients', 'employees', 'users'] LOOP
    EXECUTE format('DROP TRIGGER %I ON %I', name || '_live', name);
  END LOOP;
END $$;
DROP FUNCTION announce_to_client(), announce_change();
ALTER TABLE tasks DROP COLUMN due_notice_for, DROP COLUMN late_notice_for;
ALTER TABLE quotations DROP COLUMN answered_at;
DROP TRIGGER projects_version ON projects;
ALTER TABLE projects DROP COLUMN cover_document_id;
ALTER TABLE documents DROP CONSTRAINT documents_project_key;
DROP TRIGGER service_requests_version ON service_requests;
DROP TRIGGER quotations_version ON quotations;
DROP TRIGGER complaints_version ON complaints;
DROP TRIGGER reservations_version ON reservations;
DROP TRIGGER tasks_version ON tasks;
DROP FUNCTION next_version();
