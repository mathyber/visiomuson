-- Optional per-model `reasoning_effort` override for the AI-generated custom effects feature.
-- Null/unset omits the param entirely, since not every model supports it.
ALTER TABLE ai_effects_settings ADD COLUMN reasoning_effort TEXT;
