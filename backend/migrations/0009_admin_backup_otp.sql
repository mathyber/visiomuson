ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_backup_code_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_backup_code_expiry INTEGER;
ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_backup_code_requested_at INTEGER;
ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_backup_code_attempts INTEGER NOT NULL DEFAULT 0;
