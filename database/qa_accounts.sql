BEGIN;
ALTER TABLE elms.users
  ADD COLUMN IF NOT EXISTS learner_reference text,
  ADD COLUMN IF NOT EXISTS birth_date date,
  ADD COLUMN IF NOT EXISTS gender text,
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS users_learner_reference_unique
  ON elms.users (lower(learner_reference)) WHERE learner_reference IS NOT NULL;
CREATE TABLE IF NOT EXISTS elms.rooms (name text PRIMARY KEY, CHECK (length(btrim(name)) BETWEEN 1 AND 200));
CREATE UNIQUE INDEX IF NOT EXISTS rooms_name_unique ON elms.rooms(lower(btrim(name)));
INSERT INTO elms.rooms(name)
SELECT min(btrim(room)) FROM (
  SELECT room FROM elms.sections UNION SELECT room FROM elms.teaching_assignments
) existing WHERE btrim(room) <> '' GROUP BY lower(btrim(room))
ON CONFLICT DO NOTHING;
ALTER TABLE elms.rooms ENABLE ROW LEVEL SECURITY;
COMMIT;
