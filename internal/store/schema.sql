CREATE TABLE matches (
 game_id text PRIMARY KEY,
 platform_id text NOT NULL,
 raw_game_id text NOT NULL,
 game_created_at timestamptz NOT NULL,
 duration_seconds integer NOT NULL CHECK(duration_seconds BETWEEN 1 AND 14400),
 mode text NOT NULL,
 patch text NOT NULL,
 fingerprint text NOT NULL,
 received_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(platform_id, raw_game_id)
);
CREATE INDEX matches_created_idx ON matches(game_created_at DESC,game_id DESC);
CREATE TABLE match_participants (
 game_id text NOT NULL REFERENCES matches ON DELETE CASCADE,
 puuid text NOT NULL,
 game_created_at timestamptz NOT NULL,
 champion_id integer NOT NULL CHECK(champion_id>0),
 is_win boolean NOT NULL,
 placement integer,
 kills integer CHECK(kills>=0), deaths integer CHECK(deaths>=0), assists integer CHECK(assists>=0),
 damage_to_champions bigint CHECK(damage_to_champions>=0), damage_taken bigint CHECK(damage_taken>=0),
 gold_earned bigint CHECK(gold_earned>=0), healing bigint CHECK(healing>=0),
 fingerprint text NOT NULL,
 PRIMARY KEY(game_id,puuid)
);
CREATE INDEX participants_history_idx ON match_participants(puuid,game_created_at DESC,game_id DESC);
CREATE TABLE match_augments (
 game_id text NOT NULL, puuid text NOT NULL, slot integer NOT NULL CHECK(slot BETWEEN 1 AND 8),
 champion_id integer NOT NULL, augment_id integer NOT NULL CHECK(augment_id>0), is_win boolean NOT NULL,
 PRIMARY KEY(game_id,puuid,slot), UNIQUE(game_id,puuid,augment_id),
 FOREIGN KEY(game_id,puuid) REFERENCES match_participants ON DELETE CASCADE
);
CREATE INDEX augments_champion_win_idx ON match_augments(champion_id,augment_id,is_win);
CREATE INDEX augments_win_idx ON match_augments(augment_id,is_win);
CREATE TABLE match_timelines (
 game_id text PRIMARY KEY REFERENCES matches ON DELETE CASCADE,
 samples_by_puuid jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(samples_by_puuid)='object')
);
CREATE TABLE guides (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 source_bvid text UNIQUE,
 title text NOT NULL,
 content jsonb NOT NULL CHECK(jsonb_typeof(content)='object'),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX guides_content_idx ON guides USING gin(content jsonb_path_ops);
CREATE TABLE sync_tasks (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 kind text NOT NULL, dedupe_key text UNIQUE, payload jsonb NOT NULL DEFAULT '{}',
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','running','completed','failed')),
 priority integer NOT NULL DEFAULT 0, attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
 available_at timestamptz NOT NULL DEFAULT now(), locked_at timestamptz, last_error text,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tasks_pending_idx ON sync_tasks(priority DESC,available_at,id) WHERE status='pending';
