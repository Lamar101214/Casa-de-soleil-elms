ALTER TABLE elms.users ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
