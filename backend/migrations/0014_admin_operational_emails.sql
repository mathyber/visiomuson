-- Per-admin toggle for operational alert emails.
ALTER TABLE users ADD COLUMN admin_operational_emails INTEGER NOT NULL DEFAULT 1;
