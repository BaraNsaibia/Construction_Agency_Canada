ALTER TABLE company_settings
  ADD COLUMN latitude numeric(8, 5) CHECK (latitude BETWEEN -90 AND 90),
  ADD COLUMN longitude numeric(8, 5) CHECK (longitude BETWEEN -180 AND 180),
  ADD CONSTRAINT company_place_is_whole CHECK ((latitude IS NULL) = (longitude IS NULL));

-- The sample office of the demonstration.
UPDATE company_settings SET latitude = 45.5017, longitude = -73.5673 WHERE is_demonstration;
