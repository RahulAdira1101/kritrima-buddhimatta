/**
 * One-time backfill for the Patient Identity Guard + family profiles feature.
 *
 * Migration 0007 gives every existing user (who has at least one report) a
 * generic placeholder "Me" profile, but cannot rename it or attach any
 * existing reports to it — patient_name/patient_age are encrypted at rest,
 * so that can only be done from application code, not raw SQL.
 *
 * This script, for every user whose primary profile is still the untouched
 * placeholder:
 *   1. Reads that user's reports (all of which start out unassigned,
 *      profile_id = NULL) in chronological order and picks the first
 *      non-empty decrypted patient_name/patient_age as the profile's real
 *      identity — renaming "Me" to it.
 *   2. Re-checks every one of that user's reports against the *renamed*
 *      profile with the same deterministic matcher used for live uploads
 *      (server/lib/identityMatch.ts). same_person and uncertain matches are
 *      attached (a lenient bar is appropriate here: this is reconciling an
 *      account's own past self, not screening a brand-new upload). Reports
 *      matterched are only ones that would resolve at that person's own
 *      account, so a different_person result at this backfill step means a
 *      genuinely mixed-history account — left unassigned on purpose so the
 *      in-app "sort them out" prompt can surface it for a manual decision.
 *
 * Idempotent: only touches profiles still named the literal placeholder
 * "Me" with no reports yet attached, and only ever attaches reports that
 * are currently unassigned. Safe to re-run (e.g. after a user resolves a
 * mixed-history report manually — this script will not touch it again).
 *
 * Run with: npx tsx server/scripts/backfillPatientProfiles.ts
 */
import { db } from "../db.js";
import { users, patientProfiles } from "../../shared/schema.js";
import {
  getProfilesByUserId,
  getUnassignedReportsByUserId,
  getHealthReportsByProfileId,
  assignReportToProfile,
} from "../storage.js";
import { eq } from "drizzle-orm";
import { matchIdentity, normalizeName, parseApproxAge, type MatchableProfile } from "../lib/identityMatch.js";
import { encryptText } from "../fieldCrypto.js";

const PLACEHOLDER_NAME = "Me";

async function renameProfile(profileId: number, displayName: string, approxAge: number | null) {
  await db
    .update(patientProfiles)
    .set({
      display_name: encryptText(displayName) as string,
      normalized_name: encryptText(normalizeName(displayName)) as string,
      approx_age: approxAge,
      updated_at: new Date(),
    })
    .where(eq(patientProfiles.id, profileId));
}

async function run() {
  const allUsers = await db.select({ id: users.id }).from(users);
  let renamed = 0;
  let attached = 0;
  let leftMixed = 0;
  let skipped = 0;

  for (const { id: userId } of allUsers) {
    const profiles = await getProfilesByUserId(userId);
    const primary = profiles.find((p) => p.is_primary);
    if (!primary || profiles.length !== 1 || primary.display_name !== PLACEHOLDER_NAME) {
      // Not an untouched auto-created placeholder (either no profiles yet,
      // already backfilled, or the user has already added family members
      // themselves) — nothing for this one-time script to do.
      skipped++;
      continue;
    }

    const existingOnProfile = await getHealthReportsByProfileId(primary.id);
    if (existingOnProfile.length > 0) {
      skipped++;
      continue; // already backfilled in a previous run
    }

    const unassigned = await getUnassignedReportsByUserId(userId);
    if (unassigned.length === 0) {
      skipped++;
      continue; // placeholder profile with genuinely no reports
    }

    // Chronological order (oldest first) so the "identity of record" is the
    // patient's earliest report, not whichever happens to sort first.
    const chronological = [...unassigned].sort(
      (a, b) => new Date(a.created_at as unknown as string).getTime() - new Date(b.created_at as unknown as string).getTime(),
    );

    const reference = chronological.find((r) => r.patient_name && r.patient_name.trim().length > 0);

    if (!reference) {
      // No report in this account ever had a readable patient name — there
      // is no signal suggesting more than one person, so attach everything
      // to the placeholder profile as-is.
      for (const report of chronological) {
        await assignReportToProfile(report.id, primary.id);
        attached++;
      }
      continue;
    }

    const displayName = reference.patient_name!.trim();
    const approxAge = parseApproxAge(reference.patient_age);
    await renameProfile(primary.id, displayName, approxAge);
    renamed++;

    const referenceProfile: MatchableProfile = {
      id: primary.id,
      display_name: displayName,
      normalized_name: normalizeName(displayName),
      approx_age: approxAge,
    };

    for (const report of chronological) {
      const match = matchIdentity({ name: report.patient_name, age: report.patient_age }, [referenceProfile]);
      // Same bar as a live upload and as ensureUserHasProfile()'s lazy
      // backfill: only an unambiguous same_person match auto-attaches.
      // "uncertain" (including no-extractable-name reports) and
      // "different_person" are left for the in-app "sort them out" panel.
      if (match.confidence === "same_person") {
        await assignReportToProfile(report.id, primary.id);
        attached++;
      } else {
        leftMixed++;
      }
    }
  }

  console.log(
    `Backfill complete. Users skipped: ${skipped}, profiles renamed: ${renamed}, reports attached: ${attached}, reports left for manual review (mixed history): ${leftMixed}.`,
  );
  process.exit(0);
}

run().catch((err) => {
  console.error("Backfill failed:", err);
  process.exit(1);
});
