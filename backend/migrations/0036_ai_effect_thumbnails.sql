ALTER TABLE saved_ai_effects ADD COLUMN IF NOT EXISTS thumbnail_path TEXT;
ALTER TABLE global_ai_effects ADD COLUMN IF NOT EXISTS thumbnail_path TEXT;
