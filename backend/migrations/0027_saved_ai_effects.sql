-- Personal library of AI-generated custom effects a user has explicitly chosen to keep for reuse
-- across projects (see CLAUDE.md's AI-effects notes) — distinct from layer_templates, which are
-- admin-curated whole-project compositions, not a single effect a user personally liked.
CREATE TABLE IF NOT EXISTS saved_ai_effects (
  id TEXT NOT NULL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL DEFAULT 'Untitled',
  prompt TEXT NOT NULL,
  code TEXT NOT NULL,
  param_schema TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_saved_ai_effects_user_id ON saved_ai_effects(user_id);
