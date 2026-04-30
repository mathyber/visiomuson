CREATE TABLE IF NOT EXISTS user_feature_usage (
  user_id TEXT NOT NULL REFERENCES users(id),
  feature TEXT NOT NULL,
  date TEXT NOT NULL,
  used_count INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, feature, date)
);
