-- Per-admin toggle for operational alert emails (readiness, render queue stuck/recovered).
ALTER TABLE users ADD COLUMN admin_operational_emails INTEGER NOT NULL DEFAULT 1;
