ALTER TABLE admin_fonts ADD COLUMN IF NOT EXISTS detected_license TEXT;
ALTER TABLE admin_fonts ADD COLUMN IF NOT EXISTS detected_license_url TEXT;
