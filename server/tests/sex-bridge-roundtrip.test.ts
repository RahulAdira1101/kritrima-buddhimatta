/**
 * Sex round-trip bridge tests — confirms that a sex value written to a profile
 * via setProfileSex is correctly consumed by resolveProfileForNewReport on the
 * next report upload (Task: manually-set sex flows into identity matching).
 *
 * resolveProfileForNewReport is the production bridge:
 *   getProfilesByUserId → MatchableProfile[] → matchIdentity → ProfileResolution
 *
 * These tests mock the storage layer so we can inject profiles whose sex field
 * already reflects a prior setProfileSex call, then assert that the resolver
 * correctly routes (or withholds) the report based on that value.
 *
 * Scenarios:
 *  1. After user manually sets sex to 'male', a report stating "M" matches.
 *  2. After user manually corrects sex from 'female' → 'male' (overwrite),
 *     a report stating "M" still matches and one stating "F" does not attach.
 *  3. A sex conflict downgrades confidence and leaves the report unassigned.
 *  4. recordProfileSex is NOT called when the profile already has a sex on
 *     file (the "only fills null" guard is respected at the bridge level).
 *  5. recordProfileSex IS called when the profile has no sex and the report
 *     states one — the bridge lazily learns the value.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import type { PatientProfile } from "../../shared/schema.js";

// ── Storage mock ──────────────────────────────────────────────────────────────
//
// profileAssignment.ts imports from "../storage.js".  We mock that module so
// we can control what getProfilesByUserId returns (simulating a profile whose
// sex was set by setProfileSex), and spy on recordProfileSex.

const mockGetProfilesByUserId = vi.fn<[number], Promise<PatientProfile[]>>();
const mockRecordProfileSex    = vi.fn<[number, string], Promise<void>>().mockResolvedValue(undefined);
const mockAssignReportToProfile = vi.fn<[string, number], Promise<void>>().mockResolvedValue(undefined);
const mockCreatePatientProfile  = vi.fn<[any], Promise<PatientProfile>>();
const mockGetUnassignedReportsByUserId = vi.fn<[number], Promise<any[]>>().mockResolvedValue([]);

vi.mock("../storage.js", () => ({
  getProfilesByUserId:           (...args: any[]) => mockGetProfilesByUserId(...args),
  recordProfileSex:              (...args: any[]) => mockRecordProfileSex(...args),
  assignReportToProfile:         (...args: any[]) => mockAssignReportToProfile(...args),
  createPatientProfile:          (...args: any[]) => mockCreatePatientProfile(...args),
  getUnassignedReportsByUserId:  (...args: any[]) => mockGetUnassignedReportsByUserId(...args),
}));

// Import AFTER mock declarations.
import { resolveProfileForNewReport } from "../lib/profileAssignment.js";

// ── Fixtures ──────────────────────────────────────────────────────────────────

function makeProfile(over: Partial<PatientProfile> & { id: number }): PatientProfile {
  return {
    user_id:                   1,
    display_name:              "Jordan Smith",
    normalized_name:           "jordan smith",
    approx_age:                40,
    sex:                       null,
    relationship:              "self",
    is_primary:                true,
    mixed_warning_dismissed:   false,
    created_at:                new Date(),
    updated_at:                new Date(),
    ...over,
  } as PatientProfile;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("resolveProfileForNewReport — sex set by setProfileSex flows into matching", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("matches same_person when profile sex (manually set to male) agrees with the report", async () => {
    // User manually set sex = 'male' via PATCH /profiles/:id → setProfileSex.
    // getProfilesByUserId now returns sex='male' for this profile.
    mockGetProfilesByUserId.mockResolvedValueOnce([
      makeProfile({ id: 1, sex: "male", approx_age: 40 }),
    ]);

    const result = await resolveProfileForNewReport(1, "Jordan Smith", "40", "M");

    expect(result.profileId).toBe(1);
    expect(result.identityReview).toBeNull();
  });

  it("leaves report unassigned when the manually-set sex conflicts with the report's stated sex", async () => {
    // User corrected sex to 'male'. A report arrives claiming female —
    // the resolver must NOT silently attach it.
    mockGetProfilesByUserId.mockResolvedValueOnce([
      makeProfile({ id: 1, sex: "male", approx_age: 40 }),
    ]);

    const result = await resolveProfileForNewReport(1, "Jordan Smith", "40", "Female");

    expect(result.profileId).toBeNull();
    expect(result.identityReview).not.toBeNull();
    // The conflict reason should be surfaced.
    const reasons: string[] = (result.identityReview as any)?.reasons ?? [];
    expect(reasons.join(" ")).toMatch(/conflict/i);
  });

  it("breaks a same-name tie toward the profile whose manually-set sex matches", async () => {
    // Two family members share 'Jordan Smith'. The user set sex separately on
    // each (dad = male, daughter = female) via PATCH /profiles/:id.
    const dad      = makeProfile({ id: 1, sex: "male",   approx_age: 45 });
    const daughter = makeProfile({ id: 2, sex: "female", approx_age: 18 });
    mockGetProfilesByUserId.mockResolvedValueOnce([dad, daughter]);

    const result = await resolveProfileForNewReport(1, "Jordan Smith", "18", "F");

    expect(result.profileId).toBe(2);   // daughter
    expect(result.identityReview).toBeNull();
  });

  it("overwrote sex is consumed: corrected sex=male matches, old sex=female would have conflicted", async () => {
    // Profile originally had sex='female' (auto-learned via recordProfileSex).
    // User corrected it to 'male' via setProfileSex.
    // The resolver should now see 'male' and match a report stating "M".
    mockGetProfilesByUserId.mockResolvedValueOnce([
      makeProfile({ id: 7, sex: "male", approx_age: 55 }),
    ]);

    const withMale = await resolveProfileForNewReport(1, "Jordan Smith", "55", "M");
    expect(withMale.profileId).toBe(7);

    // Contrast: had the sex still been 'female' (un-corrected), a report
    // stating "M" would have produced a conflict and left the report unassigned.
    mockGetProfilesByUserId.mockResolvedValueOnce([
      makeProfile({ id: 7, sex: "female", approx_age: 55 }),
    ]);

    const withFemale = await resolveProfileForNewReport(1, "Jordan Smith", "55", "M");
    expect(withFemale.profileId).toBeNull();
  });

  it("does NOT call recordProfileSex when the profile already has sex on file", async () => {
    // Profile sex was set manually (or previously learned) — recordProfileSex
    // should be skipped because the bridge checks !matchedProfile.sex first.
    mockGetProfilesByUserId.mockResolvedValueOnce([
      makeProfile({ id: 1, sex: "male", approx_age: 40 }),
    ]);

    await resolveProfileForNewReport(1, "Jordan Smith", "40", "M");

    expect(mockRecordProfileSex).not.toHaveBeenCalled();
  });

  it("DOES call recordProfileSex when the profile has no sex and the report states one", async () => {
    // Profile has no sex on file (sex = null). The report states "F".
    // The bridge should lazily learn the value via recordProfileSex.
    mockGetProfilesByUserId.mockResolvedValueOnce([
      makeProfile({ id: 1, sex: null, approx_age: 40 }),
    ]);

    await resolveProfileForNewReport(1, "Jordan Smith", "40", "F");

    expect(mockRecordProfileSex).toHaveBeenCalledWith(1, "female");
  });
});
