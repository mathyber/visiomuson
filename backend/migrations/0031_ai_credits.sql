-- Internal, non-purchasable currency ("credits") that caps how many AI-effect generate/refine
-- calls a non-admin user gets per day — see backend/src/aiEffects/credits.ts.
ALTER TABLE ai_effects_settings ADD COLUMN daily_credit_grant INTEGER;
ALTER TABLE ai_effects_settings ADD COLUMN credit_value_usd REAL;

CREATE TABLE IF NOT EXISTS user_ai_credits (
  user_id TEXT NOT NULL PRIMARY KEY REFERENCES users(id),
  balance INTEGER NOT NULL,
  last_grant_date TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
