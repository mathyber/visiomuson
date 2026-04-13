ALTER TABLE users ADD COLUMN IF NOT EXISTS pending_email TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pending_email_verification_token TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pending_email_verification_token_expiry INTEGER;
