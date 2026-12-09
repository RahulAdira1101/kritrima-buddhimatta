-- Content-addressed cache of AI report analyses. Keyed by a hash of
-- (language + report text) so re-uploading or retrying the same report is free.
-- The `result` column stores the encrypted analysis JSON (same at-rest
-- protection as health_reports.analysis_data).
CREATE TABLE IF NOT EXISTS "ai_analysis_cache" (
  "content_hash" text PRIMARY KEY NOT NULL,
  "result" jsonb NOT NULL,
  "created_at" timestamptz DEFAULT now()
);
