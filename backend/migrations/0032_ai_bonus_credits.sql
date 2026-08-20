-- Non-expiring, admin-grantable credit balance layered on top of the daily allowance (see
-- backend/src/aiEffects/credits.ts) — a scaffold for a future paid top-up flow. Lives on the same
-- per-user row as the daily balance rather than a new table, since it's keyed the same way and
-- always read/written alongside it.
ALTER TABLE user_ai_credits ADD COLUMN bonus_balance INTEGER NOT NULL DEFAULT 0;
