-- One row per (user, item) a user has starred in the visual picker. `kind`+`ref_id` together
-- identify the item across every pickable kind (built-in 2D effect / 3D scene / spectrum style /
-- saved AI effect / global AI effect) without needing a join per kind.
CREATE TABLE IF NOT EXISTS favorite_effects (
  id TEXT NOT NULL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL, -- 'effect' | '3d' | 'spectrum' | 'saved' | 'global'
  ref_id TEXT NOT NULL, -- registry key for effect/3d/spectrum, row id for saved/global
  created_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS favorite_effects_user_kind_ref_idx
  ON favorite_effects(user_id, kind, ref_id);
