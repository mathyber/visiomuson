-- Admin-curated AI effects visible to every user as if they were regular hand-written effects —
-- analogous to layer_templates (admin-created, publicly listable, no per-user access gate), but
-- at single-effect granularity instead of a whole project composition. Distinct from
-- saved_ai_effects (a private per-user library gated behind ai_effects_enabled): these have no
-- owner-visibility restriction and carry the display metadata (category/icon) a regular effect
-- needs to blend into the picker grid indistinguishably.
CREATE TABLE IF NOT EXISTS global_ai_effects (
  id TEXT NOT NULL PRIMARY KEY,
  name TEXT NOT NULL DEFAULT 'Untitled',
  category TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT '✨',
  code TEXT NOT NULL,
  param_schema TEXT NOT NULL DEFAULT '{}',
  created_by_user_id TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL
);
