-- Additive development migration. No patient rows are deleted or rewritten.
-- Production: apply through the reviewed deployment schema/migration flow.
BEGIN;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_active_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE users ADD COLUMN IF NOT EXISTS retention_warning_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reminder_opted_in_at timestamptz;
ALTER TABLE users ALTER COLUMN email_reminders_enabled SET DEFAULT false;
ALTER TABLE diet_charts ALTER COLUMN email_reminders_enabled SET DEFAULT false;
ALTER TABLE health_reports ADD COLUMN IF NOT EXISTS processing_consent_id text;
ALTER TABLE ai_analysis_cache ADD COLUMN IF NOT EXISTS owner_key text;
ALTER TABLE ai_analysis_cache ADD COLUMN IF NOT EXISTS processing_consent_id text;
ALTER TABLE translation_cache ADD COLUMN IF NOT EXISTS owner_key text;
ALTER TABLE translation_cache ADD COLUMN IF NOT EXISTS processing_consent_id text;
ALTER TABLE translation_tasks ADD COLUMN IF NOT EXISTS owner_key text;
ALTER TABLE translation_tasks ADD COLUMN IF NOT EXISTS processing_consent_id text;
CREATE TABLE IF NOT EXISTS privacy_consents (
 id text PRIMARY KEY, owner_key text NOT NULL,
 user_id integer REFERENCES users(id) ON DELETE CASCADE, version text NOT NULL,
 subject text NOT NULL, profile_id integer REFERENCES patient_profiles(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(), withdrawn_at timestamptz
);
CREATE TABLE IF NOT EXISTS privacy_requests (
 id text PRIMARY KEY, user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 kind text NOT NULL, details text NOT NULL,
 profile_id integer REFERENCES patient_profiles(id) ON DELETE CASCADE,
 status text NOT NULL DEFAULT 'received', response text,
 created_at timestamptz NOT NULL DEFAULT now(), due_at timestamptz NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS guardian_verifications (
 profile_id integer PRIMARY KEY REFERENCES patient_profiles(id) ON DELETE CASCADE,
 user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 request_id text NOT NULL REFERENCES privacy_requests(id) ON DELETE CASCADE,
 verified_by integer NOT NULL REFERENCES users(id), verification_reference text NOT NULL,
 verified_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz
);
CREATE TABLE IF NOT EXISTS private_uploads (
 filename text PRIMARY KEY, owner_key text NOT NULL,
 user_id integer REFERENCES users(id) ON DELETE CASCADE,
 consent_id text NOT NULL REFERENCES privacy_consents(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
