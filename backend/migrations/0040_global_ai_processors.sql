-- Admin-curated AI processors visible to every user — the processor-step counterpart of
-- global_ai_effects. No category/icon: unlike effects, processors aren't grouped into category
-- tabs in their picker (just "Мои"/"Встроенные" — see AddProcessorLibraryModal.tsx).
CREATE TABLE IF NOT EXISTS global_ai_processors (
  id TEXT NOT NULL PRIMARY KEY,
  name TEXT NOT NULL DEFAULT 'Untitled',
  code TEXT NOT NULL,
  param_schema TEXT NOT NULL DEFAULT '{}',
  font TEXT,
  thumbnail_path TEXT,
  created_by_user_id TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL
);
