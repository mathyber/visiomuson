-- Persisted log of every /generate and /refine call for the AI-generated custom effects feature —
-- previously only visible as ephemeral server log lines (backend) or React state that vanished on
-- reload (the client-side retry loop's verify outcomes). group_id + attempt_number correlate every
-- attempt made within a single Generate/Fix button click, so an admin can see not just that a
-- retry happened but *why* (verify_status/verify_reason/verify_kind, reported back by the client
-- once its isolated sandbox verification finishes).
CREATE TABLE IF NOT EXISTS ai_effect_generations (
  id TEXT NOT NULL PRIMARY KEY,
  user_id TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL,
  kind TEXT NOT NULL,
  group_id TEXT NOT NULL,
  attempt_number INTEGER NOT NULL,
  prompt TEXT NOT NULL,
  instruction TEXT,
  code TEXT,
  param_schema TEXT,
  outcome TEXT NOT NULL,
  verify_status TEXT,
  verify_reason TEXT,
  verify_kind TEXT
);

CREATE INDEX IF NOT EXISTS idx_ai_effect_generations_created_at ON ai_effect_generations(created_at);
CREATE INDEX IF NOT EXISTS idx_ai_effect_generations_group_id ON ai_effect_generations(group_id);
