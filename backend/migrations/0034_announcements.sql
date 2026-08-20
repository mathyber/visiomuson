-- Admin-authored informational notices shown to every visitor until each user dismisses them.
-- Distinct from a single global "seen" flag: announcement_dismissals tracks per-user, so closing
-- one notice never hides others, and re-activating a notice doesn't un-dismiss it for anyone.
CREATE TABLE IF NOT EXISTS announcements (
  id TEXT NOT NULL PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  active INTEGER NOT NULL DEFAULT 1,
  created_by_user_id TEXT REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS announcement_dismissals (
  id TEXT NOT NULL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  announcement_id TEXT NOT NULL REFERENCES announcements(id),
  dismissed_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS announcement_dismissals_user_announcement_idx
  ON announcement_dismissals(user_id, announcement_id);
