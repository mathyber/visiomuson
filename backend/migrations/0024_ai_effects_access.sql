-- Per-user allowlist toggle for the experimental AI-generated custom effect feature.
ALTER TABLE users ADD COLUMN ai_effects_enabled INTEGER NOT NULL DEFAULT 0;
