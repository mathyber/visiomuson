CREATE TABLE IF NOT EXISTS crossing_presets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT 'Untitled',
  config TEXT NOT NULL DEFAULT '[]',
  created_by_user_id TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
