ALTER TABLE users ADD COLUMN last_login_at timestamptz;
ALTER TABLE users ADD COLUMN last_sync_at timestamptz;
CREATE TABLE admin_actions (
 id bigserial PRIMARY KEY,
 actor_id text NOT NULL REFERENCES users(id),
 target_id text NOT NULL REFERENCES users(id),
 action text NOT NULL CHECK(action='password_reset'),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_actions_recent_idx ON admin_actions(created_at DESC,id DESC);
