ALTER TABLE users ADD COLUMN nickname text NOT NULL DEFAULT '' CHECK(char_length(nickname)<=24);
ALTER TABLE users ADD COLUMN avatar_version text NOT NULL DEFAULT '' CHECK(avatar_version='' OR avatar_version ~ '^[a-f0-9]{64}$');
ALTER TABLE users ADD COLUMN avatar_png bytea CHECK(octet_length(avatar_png)<=131072);
