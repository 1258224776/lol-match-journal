ALTER TABLE account_collections ADD COLUMN IF NOT EXISTS skin_acquired_at jsonb NOT NULL DEFAULT '{}'::jsonb;
