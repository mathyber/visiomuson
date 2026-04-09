CREATE TABLE IF NOT EXISTS render_policy (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by_user_id TEXT
);

CREATE TABLE IF NOT EXISTS render_policy_history (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  created_by_user_id TEXT
);
