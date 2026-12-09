-- Reconcile drift between shared/schema.ts and the live database.
--
-- shared/schema.ts declares `email: text("email").notNull().unique()` on
-- `users`, which Drizzle names `users_email_unique` by convention. Some
-- environments' `users` table instead carries Postgres's auto-generated
-- default name `users_email_key` for that same unique constraint (created
-- before this naming convention was in place). Because `drizzle-kit push`
-- matches constraints by name, it doesn't recognize `users_email_key` as
-- satisfying the schema and instead plans to ADD `users_email_unique`,
-- which triggers an interactive, data-destroying "truncate users table?"
-- confirmation that a non-interactive push can never answer.
--
-- This is a metadata-only rename (zero data loss, zero downtime) that makes
-- the on-disk constraint name match what Drizzle expects, so `drizzle-kit
-- push` reports "No changes detected" instead of proposing a truncate.
-- Guarded so it is a no-op on any environment where the constraint is
-- already correctly named (e.g. one where `drizzle-kit push` created it
-- from scratch) or genuinely missing.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'users_email_key' AND conrelid = 'users'::regclass
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'users_email_unique' AND conrelid = 'users'::regclass
  ) THEN
    ALTER TABLE users RENAME CONSTRAINT users_email_key TO users_email_unique;
  END IF;
END $$;
