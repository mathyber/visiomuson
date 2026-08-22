ALTER TABLE ai_effect_generations ADD COLUMN IF NOT EXISTS target TEXT NOT NULL DEFAULT 'effect';
