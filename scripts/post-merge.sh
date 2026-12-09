#!/bin/bash
set -e
npm install --legacy-peer-deps

# Reconcile pre-existing schema drift before every push --force below.
#
# `users.email` is declared `.unique()` in shared/schema.ts, which Drizzle
# names `users_email_unique` by convention. Some environments' `users` table
# instead carries Postgres's auto-generated default name `users_email_key`
# for that same constraint (created before this naming convention was in
# place). Because `drizzle-kit push` matches constraints by name, it doesn't
# recognize `users_email_key` as satisfying the schema and instead plans to
# ADD `users_email_unique` -- which the `--force` flag below would then
# silently accept, truncating the `users` table. This is a metadata-only
# rename (zero data loss) that must run before push so push never sees the
# drift. Guarded/idempotent: a no-op wherever the constraint is already
# correctly named or missing.
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "
DO \$\$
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
END \$\$;
"

npx drizzle-kit push --force
