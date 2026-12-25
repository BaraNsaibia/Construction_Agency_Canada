DROP TRIGGER building_components_live ON building_components;
ALTER TABLE building_components DROP COLUMN edited;
DELETE FROM building_models WHERE file_key IS NULL;
ALTER TABLE building_models
  DROP CONSTRAINT building_models_current_ready, DROP CONSTRAINT building_models_ready,
  DROP COLUMN report, DROP COLUMN level_names, DROP COLUMN size_bytes, DROP COLUMN source_key, DROP COLUMN original_name, DROP COLUMN status,
  ALTER COLUMN file_key SET NOT NULL;
