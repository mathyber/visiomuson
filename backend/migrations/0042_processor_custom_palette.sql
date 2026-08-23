ALTER TABLE saved_ai_processors ADD COLUMN IF NOT EXISTS custom_palette TEXT;
ALTER TABLE saved_ai_processors ADD COLUMN IF NOT EXISTS use_custom_palette INTEGER NOT NULL DEFAULT 0;
ALTER TABLE global_ai_processors ADD COLUMN IF NOT EXISTS custom_palette TEXT;
ALTER TABLE global_ai_processors ADD COLUMN IF NOT EXISTS use_custom_palette INTEGER NOT NULL DEFAULT 0;
