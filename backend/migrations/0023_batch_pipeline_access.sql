-- Per-user toggle for the allowlisted batch highlight->render pipeline.
ALTER TABLE users ADD COLUMN batch_pipeline_enabled INTEGER NOT NULL DEFAULT 0;
