CREATE TABLE account_emails (
    user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    email text NOT NULL UNIQUE,
    verified_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE email_challenges (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose text NOT NULL CHECK (purpose IN ('bind', 'reset')),
    email text NOT NULL,
    code_hash text NOT NULL CHECK (length(code_hash)=64),
    auth_version bigint NOT NULL,
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
    expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes',
    UNIQUE(user_id,purpose)
);
