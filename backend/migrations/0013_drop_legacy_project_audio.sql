-- Account audio only: clear per-project file paths (old rows lose playable audio until re-upload).
UPDATE projects SET audio_path = NULL;

UPDATE projects SET audio_file_name = NULL WHERE audio_asset_id IS NULL;
