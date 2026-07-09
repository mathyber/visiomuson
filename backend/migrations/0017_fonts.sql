CREATE TABLE IF NOT EXISTS admin_fonts (
  id TEXT NOT NULL PRIMARY KEY,
  family TEXT NOT NULL,
  label TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  license_type TEXT NOT NULL,
  uploaded_by_user_id TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS user_fonts (
  id TEXT NOT NULL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family TEXT NOT NULL,
  label TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  byte_size INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_fonts_user_id ON user_fonts(user_id);

ALTER TABLE user_storage_stats ADD COLUMN IF NOT EXISTS font_bytes INTEGER NOT NULL DEFAULT 0;
