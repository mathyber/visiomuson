-- AI effects opened up to everyone: flips existing accounts on. New signups get it explicitly on
-- via auth/routes.ts's /register insert from here on (SQLite can't ALTER COLUMN a default in
-- place, so the column's own DEFAULT clause from 0024_ai_effects_access.sql is left as 0 — it's
-- moot since every insert path now sets the field explicitly). The per-user toggle in the admin
-- panel remains, now used to revoke access from individual accounts rather than to allowlist them.
UPDATE users SET ai_effects_enabled = 1;
