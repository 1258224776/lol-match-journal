-- Manual annotations remain in account_companions. Client evidence is separate.
CREATE TABLE account_friend_relationships (
 account_id text NOT NULL REFERENCES user_game_accounts(id) ON DELETE CASCADE,
 puuid text NOT NULL,
 game_name text NOT NULL DEFAULT '', tag_line text NOT NULL DEFAULT '',
 first_seen_at timestamptz NOT NULL, last_seen_at timestamptz NOT NULL,
 absence_count smallint NOT NULL DEFAULT 0 CHECK (absence_count BETWEEN 0 AND 2),
 absent_since timestamptz,
 PRIMARY KEY(account_id,puuid),
 CHECK (last_seen_at >= first_seen_at),
 CHECK ((absence_count=0 AND absent_since IS NULL) OR (absence_count>0 AND absent_since IS NOT NULL))
);
CREATE TABLE account_friend_sync (
 account_id text PRIMARY KEY REFERENCES user_game_accounts(id) ON DELETE CASCADE,
 last_attempt_at timestamptz NOT NULL,
 last_attempt_status text NOT NULL CHECK (last_attempt_status IN ('complete','unavailable')),
 last_complete_at timestamptz,
 received_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE account_friend_receipts (
 account_id text NOT NULL REFERENCES user_game_accounts(id) ON DELETE CASCADE,
 sync_id text NOT NULL,
 fingerprint text NOT NULL,
 status text NOT NULL CHECK (status IN ('complete','unavailable')),
 observed_at timestamptz NOT NULL,
 friend_count integer NOT NULL CHECK (friend_count BETWEEN 0 AND 5000),
 received_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(account_id,sync_id)
);
