CREATE TABLE IF NOT EXISTS layer_templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT 'Untitled',
  source_project_id TEXT,
  created_by_user_id TEXT REFERENCES users(id),
  layers TEXT NOT NULL DEFAULT '[]',
  thumbnail_path TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
