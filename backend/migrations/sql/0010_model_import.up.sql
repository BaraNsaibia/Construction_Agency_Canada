ALTER TABLE building_models
  ALTER COLUMN file_key DROP NOT NULL,
  ADD COLUMN status text NOT NULL DEFAULT 'READY' CHECK (status IN ('CONVERTING', 'READY', 'FAILED')),
  ADD COLUMN original_name text,
  ADD COLUMN source_key text,
  ADD COLUMN size_bytes bigint CHECK (size_bytes > 0),
  ADD COLUMN level_names jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN report jsonb NOT NULL DEFAULT '{}',
  ADD CONSTRAINT building_models_ready CHECK (status <> 'READY' OR file_key IS NOT NULL),
  ADD CONSTRAINT building_models_current_ready CHECK (NOT is_current OR status = 'READY');
COMMENT ON COLUMN building_models.source_key IS 'The IFC file a model was converted from.';
COMMENT ON COLUMN building_models.level_names IS 'Names of the storeys in the source, by level number.';

ALTER TABLE building_components ADD COLUMN edited boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN building_components.edited IS 'Somebody corrected the name, kind or level. A new revision keeps the correction.';

CREATE TRIGGER building_components_live AFTER UPDATE ON building_components FOR EACH STATEMENT EXECUTE FUNCTION announce_change();
