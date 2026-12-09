/**
 * Attaches a newly analyzed report to the right family profile — shared by
 * both upload paths (immediate /api/reports and the queued/background
 * analysis path), since queue-pending reports only learn the patient's name
 * once analysis finishes, not at upload time.
 */
import { createPatientProfile, getProfilesByUserId, getUnassignedReportsByUserId, assignReportToProfile, recordProfileSex } from "../storage.js";
import type { PatientProfile } from "../../shared/schema.js";
import { matchIdentity, normalizeName, normalizeSex, parseApproxAge, isUsableName, type MatchableProfile } from "./identityMatch.js";

export interface ProfileResolution {
  profileId: number | null;
  identityReview: Record<string, unknown> | null;
}

/**
 * Auto-creates the account's first ("self") profile the very first time, and
 * otherwise runs the deterministic identity match. Never blocks the upload:
 * same_person/uncertain attach immediately (uncertain is flagged for a
 * lightweight "is this you?" confirm), different_person is left unassigned
 * pending an explicit choice from the mismatch dialog.
 */
export async function resolveProfileForNewReport(
  userId: number,
  extractedName: string | null | undefined,
  extractedAge: string | null | undefined,
  extractedSex?: string | null | undefined,
): Promise<ProfileResolution> {
  const profiles = await getProfilesByUserId(userId);
  if (profiles.length === 0) {
    // A placeholder like "Patient" (extraction's fallback when it couldn't
    // read a name) must never become the account's actual profile name.
    const displayName = isUsableName(normalizeName(extractedName)) ? extractedName!.trim() : "Me";
    const created = await createPatientProfile({
      user_id: userId,
      display_name: displayName,
      normalized_name: normalizeName(displayName),
      approx_age: parseApproxAge(extractedAge),
      sex: normalizeSex(extractedSex),
      relationship: "self",
      is_primary: true,
    });
    return { profileId: created.id, identityReview: null };
  }

  const matchable: MatchableProfile[] = profiles.map((p) => ({
    id: p.id,
    display_name: p.display_name,
    normalized_name: p.normalized_name,
    approx_age: p.approx_age,
    sex: p.sex,
  }));
  const match = matchIdentity({ name: extractedName, age: extractedAge, sex: extractedSex }, matchable);

  if (match.confidence === "same_person") {
    // Lazily learn the profile's sex from the first confidently-matched
    // report that explicitly states it, so pre-existing profiles gain the
    // signal over time (recordProfileSex only ever fills a null).
    const statedSex = normalizeSex(extractedSex);
    const matchedProfile = profiles.find((p) => p.id === match.matchedProfileId);
    if (statedSex && matchedProfile && !matchedProfile.sex) {
      await recordProfileSex(matchedProfile.id, statedSex);
    }
    return { profileId: match.matchedProfileId, identityReview: null };
  }
  // uncertain and different_person both hold the report unassigned
  // (profile_id stays null) until the patient explicitly confirms who it
  // belongs to — attaching a guessed profile here, even provisionally,
  // is exactly the silent cross-person mixing this guard exists to
  // prevent. The best guess is still surfaced via identityReview so the
  // mismatch dialog / "unassigned reports" list can offer it as a
  // one-click option.
  return { profileId: null, identityReview: { ...match, resolvedAt: null } };
}

/**
 * Lazily migrates a pre-existing account onto the Patient Identity Guard the
 * first time it is touched after deploy, instead of relying on a one-off
 * migration script that the configured deploy path (`drizzle-kit push`,
 * which only reconciles table shape from shared/schema.ts) never runs.
 *
 * Guarantees every authenticated user has at least one profile before any
 * profile-scoped read/write proceeds, so callers like getActiveProfileId()
 * never have to fall back to an unscoped, cross-person query. Idempotent —
 * a user who already has profiles is returned unchanged; a user with none
 * gets a primary profile named after their earliest report (falling back to
 * "Me" if no report ever had a readable name), with any of their existing
 * reports that plausibly match that name/age attached to it. Reports that
 * don't match are deliberately left unassigned for the "sort them out" flow,
 * exactly as the standalone backfill script does — this function *is* that
 * backfill, just triggered on first use instead of on deploy.
 */
export async function ensureUserHasProfile(userId: number): Promise<PatientProfile[]> {
  const existing = await getProfilesByUserId(userId);
  if (existing.length > 0) return existing;

  const priorReports = await getUnassignedReportsByUserId(userId);
  const chronological = [...priorReports].sort(
    (a, b) => new Date(a.created_at as unknown as string).getTime() - new Date(b.created_at as unknown as string).getTime(),
  );
  const reference = chronological.find((r) => isUsableName(normalizeName(r.patient_name)));

  if (!reference) {
    // Nothing in this account's history ever had a readable patient name —
    // there is no signal suggesting more than one person, so a generic
    // "Me" profile takes everything as-is rather than stranding a solo
    // account's only report(s) as permanently unassigned.
    const created = await createPatientProfile({
      user_id: userId,
      display_name: "Me",
      normalized_name: normalizeName("Me"),
      approx_age: null,
      relationship: "self",
      is_primary: true,
    });
    for (const report of chronological) {
      await assignReportToProfile(report.id, created.id);
    }
    return [created];
  }

  const displayName = reference.patient_name!.trim();
  const approxAge = parseApproxAge(reference.patient_age);
  const created = await createPatientProfile({
    user_id: userId,
    display_name: displayName,
    normalized_name: normalizeName(displayName),
    approx_age: approxAge,
    relationship: "self",
    is_primary: true,
  });

  const referenceProfile: MatchableProfile = {
    id: created.id,
    display_name: displayName,
    normalized_name: normalizeName(displayName),
    approx_age: approxAge,
  };
  for (const report of chronological) {
    const match = matchIdentity({ name: report.patient_name, age: report.patient_age }, [referenceProfile]);
    // Only an unambiguous same_person match auto-attaches here — the same
    // bar as a live upload. "uncertain" (including reports with no
    // extractable name at all, which matchIdentity also reports as
    // uncertain) and "different_person" are left unassigned rather than
    // guessed onto this profile; the "sort them out" panel lets the patient
    // resolve those explicitly instead of the guard silently mixing them.
    if (match.confidence === "same_person") {
      await assignReportToProfile(report.id, created.id);
    }
  }

  return [created];
}
