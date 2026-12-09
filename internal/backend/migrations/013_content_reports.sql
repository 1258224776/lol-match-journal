CREATE TABLE content_reports (
 id text PRIMARY KEY,
 user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 request_id text NOT NULL,
 fingerprint text NOT NULL,
 kind text NOT NULL DEFAULT 'correction' CHECK(kind IN ('correction','suggestion')),
 category text NOT NULL CHECK(category IN ('augment','item','champion','map','patch','experience','feature','other')),
 title text NOT NULL CHECK(char_length(title) BETWEEN 4 AND 100),
 entry_name text NOT NULL DEFAULT '' CHECK(char_length(entry_name)<=100),
 patch text NOT NULL DEFAULT '' CHECK(char_length(patch)<=24),
 location text NOT NULL DEFAULT '' CHECK(char_length(location)<=500),
 body text NOT NULL CHECK(char_length(body) BETWEEN 10 AND 4000),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved')),
 notification text NOT NULL DEFAULT 'pending' CHECK(notification IN ('pending','sending','sent','failed')),
 attempts integer NOT NULL DEFAULT 0,
 lease text NOT NULL DEFAULT '',
 next_attempt_at timestamptz NOT NULL DEFAULT now(),
 notified_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(user_id,request_id)
);
CREATE INDEX content_reports_owner ON content_reports(user_id,created_at DESC,id);
CREATE INDEX content_reports_status ON content_reports(status,created_at DESC,id);
CREATE INDEX content_reports_delivery ON content_reports(next_attempt_at) WHERE notification IN ('pending','sending');
