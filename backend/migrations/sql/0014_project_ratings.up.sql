-- What a client thinks of their own project, from 1 to 5 stars. One rating for each project.
CREATE TABLE project_ratings (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id bigint NOT NULL UNIQUE,
  client_id bigint NOT NULL REFERENCES clients,
  stars smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment text CHECK (length(btrim(comment)) BETWEEN 1 AND 1000),
  language text NOT NULL CHECK (language IN ('en', 'fr')),
  may_publish boolean NOT NULL DEFAULT false,
  public_name text CHECK (length(btrim(public_name)) BETWEEN 1 AND 60),
  -- When the client wrote or last changed it.
  rated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  published_by bigint REFERENCES users,
  is_demonstration boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Only the client of a project can rate it.
  FOREIGN KEY (project_id, client_id) REFERENCES projects (id, client_id),
  CHECK (NOT may_publish OR public_name IS NOT NULL),
  CONSTRAINT project_ratings_consent CHECK (published_at IS NULL OR may_publish)
);
COMMENT ON COLUMN project_ratings.may_publish IS 'The client allows the company to show the rating on its website, under public_name.';
COMMENT ON COLUMN project_ratings.language IS 'The language the comment was written in.';
CREATE INDEX project_ratings_client ON project_ratings (client_id);
CREATE INDEX project_ratings_newest ON project_ratings (rated_at DESC, id DESC);

-- Whoever changes a rating takes it off the website, until an administrator has read the new one.
CREATE FUNCTION rating_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.stars, NEW.comment, NEW.may_publish, NEW.public_name) IS DISTINCT FROM (OLD.stars, OLD.comment, OLD.may_publish, OLD.public_name) THEN
    NEW.rated_at := now();
    NEW.published_at := NULL;
    NEW.published_by := NULL;
  END IF;
  NEW.version := OLD.version + 1;
  RETURN NEW;
END $$;
CREATE TRIGGER project_ratings_changed BEFORE UPDATE ON project_ratings FOR EACH ROW EXECUTE FUNCTION rating_changed();

CALL track_updates('project_ratings');
CREATE TRIGGER project_ratings_live AFTER INSERT OR UPDATE OR DELETE ON project_ratings FOR EACH STATEMENT EXECUTE FUNCTION announce_change();
CREATE TRIGGER project_ratings_client_live AFTER INSERT OR UPDATE OR DELETE ON project_ratings FOR EACH ROW EXECUTE FUNCTION announce_to_client();

GRANT SELECT, INSERT, UPDATE, DELETE ON project_ratings TO corbel_app;
