-- Personal library of AI-generated post-processing ('aiCustom' chain step, process()) a user has
-- explicitly chosen to keep for reuse — the processor-step counterpart of saved_ai_effects. Has
-- `font` (aiProcessorFont's saved value) instead of a palette column: a processor step has no
-- palette field of its own to seed (see client.ts's ProcessorChainFields doc comment).
CREATE TABLE IF NOT EXISTS saved_ai_processors (
  id TEXT NOT NULL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL DEFAULT 'Untitled',
  prompt TEXT NOT NULL,
  code TEXT NOT NULL,
  param_schema TEXT NOT NULL DEFAULT '{}',
  font TEXT,
  thumbnail_path TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_saved_ai_processors_user_id ON saved_ai_processors(user_id);
