ALTER TABLE render_jobs ADD COLUMN IF NOT EXISTS estimated_output_bytes INTEGER;

CREATE TABLE IF NOT EXISTS storage_policy (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by_user_id TEXT
);

CREATE TABLE IF NOT EXISTS storage_policy_history (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  created_by_user_id TEXT
);

CREATE TABLE IF NOT EXISTS user_storage_stats (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  project_media_bytes INTEGER NOT NULL DEFAULT 0,
  render_outputs_bytes INTEGER NOT NULL DEFAULT 0,
  total_bytes INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  recalculated_at INTEGER NOT NULL
);
