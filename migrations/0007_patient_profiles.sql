-- Patient identity guard + family profiles.
--
-- Introduces one profile per real person under an account so reports for
-- different people (e.g. a spouse or child sharing the login) can never
-- silently land in the same timeline and corrupt age-based severity
-- adjustments or trend comparisons.
--
-- Non-destructive backfill: every user gets a "self" profile named after
-- their first report's patient_name (or a generic fallback), and every
-- existing report whose (decrypted) patient_name matches that user's own
-- first-report name is attached to it. Reports that don't match anything
-- (a mixed-history account) are deliberately left with profile_id = NULL —
-- the app surfaces a one-time "sort them out" prompt for those instead of
-- guessing and getting it wrong.
--
-- patient_name is encrypted at rest (see server/fieldCrypto.ts), so this
-- migration cannot do name-matching in SQL. It only creates the schema and
-- gives every user a primary "self" profile; server/scripts/backfillPatientProfiles.ts
-- performs the actual decrypt-compare-attach backfill once the app can run it.

BEGIN;

CREATE TABLE IF NOT EXISTS patient_profiles (
  id                        SERIAL PRIMARY KEY,
  user_id                   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  display_name              TEXT NOT NULL,
  normalized_name           TEXT NOT NULL,
  approx_age                INTEGER,
  relationship              TEXT NOT NULL DEFAULT 'self',
  is_primary                BOOLEAN NOT NULL DEFAULT false,
  mixed_warning_dismissed   BOOLEAN NOT NULL DEFAULT false,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS patient_profiles_user_id_idx ON patient_profiles(user_id);

ALTER TABLE health_reports ADD COLUMN IF NOT EXISTS profile_id INTEGER REFERENCES patient_profiles(id);
ALTER TABLE health_reports ADD COLUMN IF NOT EXISTS identity_review JSONB;

CREATE INDEX IF NOT EXISTS health_reports_profile_id_idx ON health_reports(profile_id);

-- Give every existing user with at least one report a primary "self"
-- profile. Display name is a generic placeholder here (patient_name is
-- encrypted, so it cannot be read in plain SQL) — the app-level backfill
-- script renames it from the decrypted first report and links matching
-- reports to it.
INSERT INTO patient_profiles (user_id, display_name, normalized_name, relationship, is_primary)
SELECT DISTINCT u.id, 'Me', 'me', 'self', true
FROM users u
WHERE EXISTS (SELECT 1 FROM health_reports hr WHERE hr.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM patient_profiles pp WHERE pp.user_id = u.id);

COMMIT;
