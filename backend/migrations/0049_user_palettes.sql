-- User-saved custom color palettes, reusable across projects/layers (like favorite_effects but
-- with a name + ordered color array instead of a bare kind/refId pointer).
CREATE TABLE IF NOT EXISTS user_palettes (
  id TEXT NOT NULL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  colors TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS user_palettes_user_idx ON user_palettes(user_id);
