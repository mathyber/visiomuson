CREATE TABLE IF NOT EXISTS client_errors (
  id TEXT NOT NULL PRIMARY KEY,
  fingerprint TEXT NOT NULL,
  message TEXT NOT NULL,
  stack TEXT,
  source TEXT NOT NULL,
  url TEXT NOT NULL,
  user_agent TEXT NOT NULL,
  user_id TEXT REFERENCES users(id),
  occurrence_count INTEGER NOT NULL DEFAULT 1,
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_client_errors_fingerprint ON client_errors(fingerprint);
CREATE INDEX IF NOT EXISTS idx_client_errors_last_seen_at ON client_errors(last_seen_at);
