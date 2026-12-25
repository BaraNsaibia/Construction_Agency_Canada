-- The company builds houses only. Earlier kinds of project become the closest kind of house.
ALTER TABLE projects DROP CONSTRAINT projects_category_check;
UPDATE projects SET category = 'house' WHERE category IN ('residential', 'commercial', 'civil');
ALTER TABLE projects ADD CONSTRAINT projects_category_check CHECK (category IN ('house', 'townhouse', 'cottage', 'renovation'));
