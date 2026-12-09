CREATE TABLE site_registration (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO site_registration(singleton) VALUES(true);
CREATE TABLE verification_requests (
 id text PRIMARY KEY,
 purpose text NOT NULL CHECK(purpose IN ('register','bind')),
 email text NOT NULL,
 user_id text REFERENCES users(id) ON DELETE CASCADE,
 auth_version bigint NOT NULL DEFAULT 0,
 code_hash text NOT NULL CHECK(length(code_hash)=64),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes',
 UNIQUE(purpose,email),
 CHECK((purpose='register' AND user_id IS NULL) OR (purpose='bind' AND user_id IS NOT NULL))
);
CREATE INDEX verification_expiry_idx ON verification_requests(expires_at);
