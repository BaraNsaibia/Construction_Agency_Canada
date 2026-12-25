CREATE TABLE building_models (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id bigint NOT NULL REFERENCES projects,
  name text NOT NULL,
  file_key text NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  is_current boolean NOT NULL DEFAULT false,
  is_demonstration boolean NOT NULL DEFAULT false,
  released_to_client_at timestamptz,
  uploaded_by bigint REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, project_id),
  UNIQUE (project_id, revision)
);
CREATE UNIQUE INDEX building_models_current ON building_models (project_id) WHERE is_current;

CREATE TABLE building_components (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  model_id bigint NOT NULL,
  project_id bigint NOT NULL,
  element_key text NOT NULL,
  name text NOT NULL,
  category text NOT NULL CHECK (category ~ '^[a-z]+$'),
  level smallint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, project_id),
  UNIQUE (model_id, element_key),
  FOREIGN KEY (model_id, project_id) REFERENCES building_models (id, project_id) ON DELETE CASCADE
);
COMMENT ON COLUMN building_components.element_key IS 'Name of the node in the GLB file.';
CREATE INDEX building_components_project ON building_components (project_id);

-- Both sides carry the project, so a part links only to tasks of its own project.
CREATE TABLE component_task_links (
  component_id bigint NOT NULL,
  task_id bigint NOT NULL,
  project_id bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (component_id, task_id),
  FOREIGN KEY (component_id, project_id) REFERENCES building_components (id, project_id) ON DELETE CASCADE,
  FOREIGN KEY (task_id, project_id) REFERENCES tasks (id, project_id) ON DELETE CASCADE
);
CREATE INDEX component_task_links_task ON component_task_links (task_id);

-- Always worked out from the tasks, so it cannot disagree with them. "Today" is the company's date.
CREATE VIEW component_status AS
SELECT c.id AS component_id, c.project_id, c.model_id, c.element_key, count(t.id)::integer AS task_count,
  CASE
    WHEN count(t.id) = 0 THEN 'NOT_LINKED'
    WHEN bool_or(t.status = 'BLOCKED') THEN 'BLOCKED'
    WHEN bool_or(t.status <> 'COMPLETED' AND t.deadline < (now() AT TIME ZONE coalesce((SELECT time_zone FROM company_settings), 'America/Toronto'))::date) THEN 'DELAYED'
    WHEN bool_and(t.status = 'COMPLETED') THEN 'COMPLETED'
    WHEN bool_and(t.status = 'TODO') THEN 'NOT_STARTED'
    ELSE 'IN_PROGRESS'
  END AS status,
  round(avg(t.completion_pct), 1) AS completion_pct
FROM building_components c
LEFT JOIN component_task_links l ON l.component_id = c.id
LEFT JOIN tasks t ON t.id = l.task_id
GROUP BY c.id;

CALL track_updates('building_models');
GRANT SELECT, INSERT, UPDATE, DELETE ON building_models, building_components, component_task_links TO corbel_app;
GRANT SELECT ON component_status TO corbel_app;
