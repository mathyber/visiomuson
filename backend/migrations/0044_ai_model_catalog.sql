CREATE TABLE IF NOT EXISTS ai_model_catalog (
  id TEXT NOT NULL PRIMARY KEY,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  label TEXT NOT NULL,
  credit_cost INTEGER NOT NULL DEFAULT 1,
  enabled_for_users INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

INSERT INTO ai_model_catalog (id, provider, model, label, credit_cost, enabled_for_users, created_at, updated_at)
VALUES ('seed-openai-gpt41mini', 'openai', 'gpt-4.1-mini', 'GPT-4.1 mini (OpenAI)', 1, 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);

UPDATE ai_effects_settings SET effect_model_id = 'seed-openai-gpt41mini' WHERE effect_model_id IS NULL;
