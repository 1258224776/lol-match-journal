CREATE TABLE account_collections (
    account_id text PRIMARY KEY REFERENCES user_game_accounts(id) ON DELETE CASCADE,
    observed_at timestamptz NOT NULL,
    champion_ids integer[] NOT NULL,
    skin_ids integer[] NOT NULL
);
