ALTER TABLE projects DROP CONSTRAINT projects_category_check;
UPDATE projects SET category = 'residential' WHERE category IN ('house', 'townhouse', 'cottage');
ALTER TABLE projects ADD CONSTRAINT projects_category_check CHECK (category IN ('residential', 'commercial', 'renovation', 'civil'));
