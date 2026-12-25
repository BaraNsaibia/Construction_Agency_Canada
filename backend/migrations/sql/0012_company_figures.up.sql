-- Figures about the company for its website, entered by an administrator. Without any, the website shows none.
ALTER TABLE company_settings
  ADD COLUMN figures jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(figures) = 'array' AND jsonb_array_length(figures) <= 4);

-- The samples of the demonstration, which the website marks as samples.
UPDATE company_settings SET figures = '[
  {"value_en": "18", "label_en": "years in business", "value_fr": "18", "label_fr": "ans d’activité"},
  {"value_en": "140", "label_en": "projects handed over", "value_fr": "140", "label_fr": "projets livrés"},
  {"value_en": "65", "label_en": "people on staff", "value_fr": "65", "label_fr": "personnes dans l’équipe"},
  {"value_en": "9 in 10", "label_en": "finished by the planned date", "value_fr": "9 sur 10", "label_fr": "terminés à la date prévue"}
]' WHERE is_demonstration;
