-- Add a user-level email reminder preference so patients who have not yet
-- generated a diet chart can still persist their weekly check-in opt-out.
-- Idempotent: safe to run on environments where the column already exists.
BEGIN;

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "email_reminders_enabled" boolean NOT NULL DEFAULT true;

COMMIT;
