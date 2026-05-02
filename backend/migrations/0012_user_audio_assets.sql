CREATE TABLE IF NOT EXISTS user_audio_assets (
  id TEXT NOT NULL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  byte_size INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_audio_assets_user_id ON user_audio_assets(user_id);

ALTER TABLE projects ADD COLUMN IF NOT EXISTS audio_asset_id TEXT REFERENCES user_audio_assets(id);

CREATE INDEX IF NOT EXISTS idx_projects_audio_asset_id ON projects(audio_asset_id);
