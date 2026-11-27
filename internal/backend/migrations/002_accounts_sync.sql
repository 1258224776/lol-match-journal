CREATE TABLE users (
 id text PRIMARY KEY,
 username text NOT NULL UNIQUE,
 password_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE user_game_accounts (
 id text PRIMARY KEY,
 user_id text NOT NULL REFERENCES users(id),
 platform_id text NOT NULL,
 puuid text NOT NULL,
 game_name text NOT NULL DEFAULT '',
 tag_line text NOT NULL DEFAULT '',
 binding_method text NOT NULL DEFAULT 'manual_confirmation' CHECK(binding_method='manual_confirmation'),
 confirmed_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(platform_id,puuid)
);
CREATE INDEX accounts_user_idx ON user_game_accounts(user_id,id);
CREATE TABLE patch_versions (
 patch text PRIMARY KEY CHECK(patch='unknown' OR patch ~ '^[0-9]+\.[0-9]+$'),
 display_name text,
 ddragon_version text,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE matches
 ADD COLUMN schema_version integer NOT NULL DEFAULT 1,
 ADD COLUMN queue_id integer,
 ADD COLUMN game_mode_raw text,
 ADD COLUMN map_id integer,
 ADD COLUMN game_type_raw text,
 ADD COLUMN game_version_raw text,
 ADD COLUMN classifier_version integer,
 ADD COLUMN data_complete boolean NOT NULL DEFAULT false;
ALTER TABLE match_participants
 ADD COLUMN platform_id text,
 ADD COLUMN patch text,
 ADD COLUMN queue_id integer,
 ADD COLUMN items integer[],
 ADD COLUMN payload jsonb,
 ADD COLUMN data_complete boolean NOT NULL DEFAULT false;
UPDATE match_participants p SET platform_id=m.platform_id,patch=m.patch FROM matches m WHERE p.game_id=m.game_id;
ALTER TABLE match_augments ADD COLUMN platform_id text, ADD COLUMN patch text, ADD COLUMN queue_id integer;
UPDATE match_augments a SET platform_id=m.platform_id,patch=m.patch FROM matches m WHERE a.game_id=m.game_id;
CREATE INDEX matches_queue_patch_idx ON matches(platform_id,queue_id,patch,game_created_at DESC,game_id DESC) WHERE schema_version=2;
CREATE INDEX participants_scoped_history_idx ON match_participants(platform_id,puuid,queue_id,patch,game_created_at DESC,game_id DESC);
CREATE INDEX participants_scoped_all_patches_idx ON match_participants(platform_id,puuid,queue_id,game_created_at DESC,game_id DESC);
CREATE INDEX augments_scope_idx ON match_augments(platform_id,queue_id,patch,champion_id,augment_id,is_win);
ALTER TABLE guides ADD COLUMN patch text, ADD COLUMN champion_id integer, ADD COLUMN patch_evidence jsonb;
CREATE INDEX guides_champion_patch_idx ON guides(champion_id,patch);
