-- Singleton admin-editable settings (API key + model) for the AI-generated custom effects
-- feature, so they can be changed from the admin panel without a redeploy. OPENAI_API_KEY /
-- AI_EFFECT_MODEL env vars remain a bootstrap fallback when this row is empty/absent.
CREATE TABLE IF NOT EXISTS ai_effects_settings (
  id TEXT NOT NULL PRIMARY KEY,
  openai_api_key TEXT,
  model TEXT,
  updated_at INTEGER,
  updated_by_user_id TEXT REFERENCES users(id)
);
