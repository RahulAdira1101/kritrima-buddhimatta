BEGIN;

CREATE TABLE IF NOT EXISTS "users" (
  "id" serial PRIMARY KEY NOT NULL,
  "email" text NOT NULL UNIQUE,
  "password_hash" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

INSERT INTO "users" ("email", "password_hash", "created_at")
SELECT DISTINCT ON (lower(trim("email")))
  lower(trim("email")),
  "password_hash",
  "created_at"
FROM "health_reports"
WHERE "email" IS NOT NULL
  AND trim("email") <> ''
  AND "password_hash" IS NOT NULL
  AND "password_hash" <> ''
ORDER BY lower(trim("email")), "created_at" DESC
ON CONFLICT ("email") DO NOTHING;

ALTER TABLE "health_reports"
  ADD COLUMN IF NOT EXISTS "user_id" integer REFERENCES "users"("id");

UPDATE "health_reports" AS report
SET "user_id" = account."id"
FROM "users" AS account
WHERE report."user_id" IS NULL
  AND lower(trim(report."email")) = account."email";

CREATE INDEX IF NOT EXISTS "health_reports_user_id_idx"
  ON "health_reports" USING btree ("user_id");

COMMIT;