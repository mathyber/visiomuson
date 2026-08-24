-- Adds admin-selectable provider/model catalog support for AI-effect/AI-processor generation
-- (modelCatalog.ts) — anthropic_api_key is a second provider key alongside the existing
-- openai_api_key, effect_model_id is a catalog id (e.g. 'openai:gpt-4.1-mini'). Null in either
-- column means "unconfigured" / "use the default catalog entry", same as every other nullable
-- settings column on this table.
ALTER TABLE ai_effects_settings ADD COLUMN anthropic_api_key TEXT;
ALTER TABLE ai_effects_settings ADD COLUMN effect_model_id TEXT;
