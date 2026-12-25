DROP TABLE quotation_lines, quotations, cost_entries, cost_items, project_progress_history, task_dependencies, tasks, project_milestones, project_members, projects, request_status_history, service_requests, services;
DROP FUNCTION recalculate_progress, refuse_dependency_loop;
DROP SEQUENCE request_numbers, project_numbers, quotation_numbers;
