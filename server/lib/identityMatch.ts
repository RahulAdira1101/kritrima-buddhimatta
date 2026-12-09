/**
 * Deterministic patient-identity matching (Patient Identity Guard).
 *
 * Purely rule-based — no AI call — so it is fast, free, and reproducible.
 * Compares the name/age extracted from a freshly-analyzed report against a
 * user's existing family profiles and returns a confidence level the caller
 * uses to decide whether to attach silently, ask "is this you?", or show a
 * full mismatch dialog. It never blocks an upload and never deletes data —
 * callers are responsible for holding ambiguous reports in a resolvable
 * pending state (see `identity_review` on health_reports).
 */

export type IdentityConfidence = "same_person" | "uncertain" | "different_person" | "no_profiles";

export interface ExtractedIdentity {
  name?: string | null;
  /** Free-form age text as extracted from the report, e.g. "63" or "63Y 5M 1D". */
  age?: string | null;
  /** Free-form sex/gender text as extracted from the report, e.g. "F", "Male".
   * Only populated when explicitly stated on the report — never inferred. */
  sex?: string | null;
}

export interface MatchableProfile {
  id: number;
  display_name: string;
  normalized_name: string;
  approx_age: number | null;
  /** Normalized "male"/"female" on file for this profile, when known. */
  sex?: string | null;
}

export interface IdentityMatchResult {
  confidence: IdentityConfidence;
  /** Best-guess profile id — populated for same_person and uncertain, and as a
   * "closest, but rejected" reference for different_person. Never used to
   * silently attach a different_person report. */
  matchedProfileId: number | null;
  reasons: string[];
  extractedName: string | null;
  extractedAge: number | null;
  /** Normalized "male"/"female" extracted from the report, when stated. */
  extractedSex?: string | null;
}

/** Normalizes free-form sex/gender text to "male" | "female" | null.
 * Deliberately strict: anything ambiguous or unrecognized returns null so
 * the signal is simply ignored rather than guessed. */
export function normalizeSex(sex: string | null | undefined): "male" | "female" | null {
  const s = (sex || "").toLowerCase().trim();
  if (!s) return null;
  if (/^(m|male|man|boy)$/.test(s)) return "male";
  if (/^(f|female|woman|girl)$/.test(s)) return "female";
  return null;
}

/** Lowercase, collapse whitespace, and strip punctuation for tolerant comparison. */
export function normalizeName(name: string | null | undefined): string {
  return (name || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // strip accents
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Values extraction returns in place of a real name when it failed to read
 * one — not a person's name. A placeholder like "patient" still normalizes
 * to a non-empty string and, left unguarded, scores a low-but-nonzero
 * similarity against any real profile name, producing a false
 * `different_person` verdict instead of the "couldn't read a name" path. */
const NAME_PLACEHOLDERS = new Set(["patient", "patient name", "unknown", "na", "not specified"]);

/** True for a normalized name (see `normalizeName`) that is usable for
 * identity comparison — non-empty, not a known extraction placeholder, and
 * contains at least one letter (rejects pure numbers/symbols). */
export function isUsableName(normalizedName: string): boolean {
  if (!normalizedName) return false;
  if (NAME_PLACEHOLDERS.has(normalizedName)) return false;
  return /[a-z]/.test(normalizedName);
}

/** Parses free-form age text ("63", "63Y 5M 1D", "63 years") into whole years. */
export function parseApproxAge(age: string | null | undefined): number | null {
  if (!age) return null;
  const match = String(age).match(/(\d{1,3})/);
  if (!match) return null;
  const years = parseInt(match[1], 10);
  return Number.isFinite(years) && years >= 0 && years <= 130 ? years : null;
}

/** Levenshtein edit distance — small, dependency-free, adequate for short names. */
function editDistance(a: string, b: string): number {
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]);
    }
  }
  return dp[a.length][b.length];
}

/** 1.0 = identical, 0.0 = completely different. */
function nameSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  const dist = editDistance(a, b);
  return 1 - dist / maxLen;
}

const SAME_PERSON_SIMILARITY = 0.85;
const UNCERTAIN_SIMILARITY = 0.55;
const MAX_PLAUSIBLE_AGE_DRIFT_YEARS = 3; // a report a few years apart from the last one is normal
// Sex agreement/conflict adjust the effective similarity used against the
// thresholds above. Conflict is weighted much harder than agreement: a stated
// sex that contradicts the profile is strong evidence of a different person
// (e.g. a parent and child sharing a first name), while agreement is only a
// mild corroboration — half the population shares any given sex.
const SEX_AGREEMENT_BONUS = 0.05;
const SEX_CONFLICT_PENALTY = 0.2;

/**
 * Matches a newly-extracted patient identity against a user's existing
 * profiles. Never AI-based, always deterministic and explainable via `reasons`.
 */
export function matchIdentity(extracted: ExtractedIdentity, profiles: MatchableProfile[]): IdentityMatchResult {
  const extractedName = normalizeName(extracted.name);
  const extractedAge = parseApproxAge(extracted.age);
  const extractedSex = normalizeSex(extracted.sex);

  if (profiles.length === 0) {
    return { confidence: "no_profiles", matchedProfileId: null, reasons: ["No existing profiles for this account yet."], extractedName: extractedName || null, extractedAge, extractedSex };
  }

  if (!isUsableName(extractedName)) {
    // No usable name — either nothing was extracted at all, or extraction
    // fell back to a placeholder like "patient"/"unknown". Either way there
    // is nothing to compare, so route this to the primary profile without
    // pretending to be confident about it.
    const primary = profiles.find((p) => p.id === profiles[0].id) ?? profiles[0];
    return {
      confidence: "uncertain",
      matchedProfileId: primary.id,
      reasons: ["Could not read a patient name from this report."],
      extractedName: null,
      extractedAge,
      extractedSex,
    };
  }

  /** "agree" | "conflict" | null (no signal on one side or the other). */
  const sexRelation = (profile: MatchableProfile): "agree" | "conflict" | null => {
    const onFile = normalizeSex(profile.sex);
    if (!extractedSex || !onFile) return null;
    return extractedSex === onFile ? "agree" : "conflict";
  };

  // Candidate selection and thresholding both use an *effective* similarity
  // that folds in sex agreement/conflict, so when two family members share a
  // first name (identical raw similarity), a stated sex on the report breaks
  // the tie toward the right person instead of leaving it to iteration order.
  const effectiveSimilarity = (profile: MatchableProfile, similarity: number): number => {
    const rel = sexRelation(profile);
    if (rel === "agree") return Math.min(1, similarity + SEX_AGREEMENT_BONUS);
    if (rel === "conflict") return similarity - SEX_CONFLICT_PENALTY;
    return similarity;
  };

  let best: { profile: MatchableProfile; similarity: number; effective: number } | null = null;
  for (const profile of profiles) {
    const similarity = nameSimilarity(extractedName, profile.normalized_name);
    const effective = effectiveSimilarity(profile, similarity);
    if (!best || effective > best.effective) best = { profile, similarity, effective };
  }

  if (!best) {
    return { confidence: "uncertain", matchedProfileId: profiles[0].id, reasons: ["No comparable profile found."], extractedName, extractedAge, extractedSex };
  }

  const reasons: string[] = [`Name similarity to "${best.profile.display_name}": ${Math.round(best.similarity * 100)}%.`];
  const ageOnFile = best.profile.approx_age;
  const ageGap = extractedAge != null && ageOnFile != null ? Math.abs(extractedAge - ageOnFile) : null;
  if (ageGap != null) reasons.push(`Age gap vs. profile on file: ${ageGap} year(s).`);
  const bestSexRelation = sexRelation(best.profile);
  if (bestSexRelation === "agree") reasons.push(`Sex on the report (${extractedSex}) matches the profile on file.`);
  if (bestSexRelation === "conflict") reasons.push(`Sex on the report (${extractedSex}) conflicts with the profile on file (${normalizeSex(best.profile.sex)}).`);

  if (best.effective >= SAME_PERSON_SIMILARITY) {
    if (ageGap != null && ageGap > MAX_PLAUSIBLE_AGE_DRIFT_YEARS * 4) {
      // Name matches closely but the age is wildly different (e.g. 8 vs 68) —
      // almost certainly two different people who happen to share a name.
      reasons.push("Age gap is too large for the same person despite the name match.");
      return { confidence: "different_person", matchedProfileId: best.profile.id, reasons, extractedName, extractedAge, extractedSex };
    }
    if (bestSexRelation === "conflict") {
      // Effective similarity should already have pushed a conflicting profile
      // below this threshold, but never silently attach on a stated-sex
      // contradiction regardless of how strong the name match is.
      reasons.push("Sex conflict prevents a confident automatic match despite the name similarity.");
      return { confidence: "uncertain", matchedProfileId: best.profile.id, reasons, extractedName, extractedAge, extractedSex };
    }
    return { confidence: "same_person", matchedProfileId: best.profile.id, reasons, extractedName, extractedAge, extractedSex };
  }

  if (best.effective >= UNCERTAIN_SIMILARITY) {
    return { confidence: "uncertain", matchedProfileId: best.profile.id, reasons, extractedName, extractedAge, extractedSex };
  }

  reasons.push("Name does not resemble any existing profile closely enough.");
  return { confidence: "different_person", matchedProfileId: best.profile.id, reasons, extractedName, extractedAge, extractedSex };
}
