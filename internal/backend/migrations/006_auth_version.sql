ALTER TABLE users ADD COLUMN auth_version bigint NOT NULL DEFAULT 1 CHECK (auth_version >= 1);
