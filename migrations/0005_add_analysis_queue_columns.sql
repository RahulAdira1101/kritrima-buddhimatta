-- Decouple account/report creation from AI analysis: a report can be saved
-- (and its account created) while analysis is still queued, retried in the
-- background, and eventually completed or marked failed.
-- Idempotent: safe to run on environments where the columns already exist.
BEGIN;

ALTER TABLE "health_reports"
  ADD COLUMN IF NOT EXISTS "analysis_status" text NOT NULL DEFAULT 'complete',
  ADD COLUMN IF NOT EXISTS "analysis_attempts" integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "analysis_provider" text,
  ADD COLUMN IF NOT EXISTS "analysis_error" text,
  ADD COLUMN IF NOT EXISTS "analysis_last_attempt_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "analysis_raw_text" text,
  ADD COLUMN IF NOT EXISTS "analysis_is_image_based" boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "health_reports_analysis_status_idx"
  ON "health_reports" ("analysis_status");

COMMIT;
