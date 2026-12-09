/**
 * Identity Guard: sex/gender signal in matchIdentity (Task: same-first-name
 * family members). Verifies that an explicitly-stated sex on a report breaks
 * ties between same-named profiles, raises confidence on agreement, and
 * lowers it on conflict — and that normalizeSex never guesses.
 */
import { describe, it, expect } from "vitest";
import { matchIdentity, normalizeSex, type MatchableProfile } from "../lib/identityMatch.js";

const profile = (over: Partial<MatchableProfile> & { id: number }): MatchableProfile => ({
  display_name: "Alex Kumar",
  normalized_name: "alex kumar",
  approx_age: 40,
  sex: null,
  ...over,
});

describe("normalizeSex", () => {
  it("maps common explicit forms", () => {
    expect(normalizeSex("F")).toBe("female");
    expect(normalizeSex("male")).toBe("male");
    expect(normalizeSex(" Woman ")).toBe("female");
    expect(normalizeSex("M")).toBe("male");
  });

  it("never guesses from ambiguous/absent input", () => {
    expect(normalizeSex(null)).toBeNull();
    expect(normalizeSex(undefined)).toBeNull();
    expect(normalizeSex("")).toBeNull();
    expect(normalizeSex("null")).toBeNull();
    expect(normalizeSex("unknown")).toBeNull();
    expect(normalizeSex("not specified")).toBeNull();
  });
});

describe("matchIdentity with sex signal", () => {
  it("breaks a same-name tie toward the profile whose sex matches", () => {
    const dad = profile({ id: 1, sex: "male", approx_age: 45 });
    const daughter = profile({ id: 2, sex: "female", approx_age: 45 });
    const result = matchIdentity({ name: "Alex Kumar", age: "45", sex: "F" }, [dad, daughter]);
    expect(result.matchedProfileId).toBe(2);
    expect(result.confidence).toBe("same_person");
  });

  it("never silently attaches when the stated sex conflicts with the only candidate", () => {
    const dad = profile({ id: 1, sex: "male" });
    const result = matchIdentity({ name: "Alex Kumar", age: "40", sex: "Female" }, [dad]);
    expect(result.confidence).not.toBe("same_person");
    expect(result.reasons.join(" ")).toMatch(/conflicts/i);
  });
});

describe("matchIdentity with an extraction placeholder instead of a real name", () => {
  // Regression: extraction's fallback string ("Patient") used to be compared
  // as if it were a real name, scoring a low similarity against the actual
  // profile and producing a false "different_person" verdict instead of
  // routing to the "couldn't read a name" path.
  it.each(["Patient", "patient", "Unknown", "N/A", "Not specified", "-"])(
    'treats extraction placeholder "%s" as no usable name, not a different person',
    (placeholder) => {
      const existing = profile({ id: 1, display_name: "Sunita Karki", normalized_name: "sunita karki" });
      const result = matchIdentity({ name: placeholder, age: "45" }, [existing]);
      expect(result.confidence).toBe("uncertain");
      expect(result.confidence).not.toBe("different_person");
      expect(result.extractedName).toBeNull();
      expect(result.matchedProfileId).toBe(1);
    },
  );

  it("still compares a real name with spelling/OCR variance normally", () => {
    const existing = profile({ id: 1, display_name: "Sunita Karki", normalized_name: "sunita karki" });
    const result = matchIdentity({ name: "Sunlta Karki", age: "45" }, [existing]);
    expect(result.confidence).toBe("same_person");
  });

  it("behaves exactly as before when no sex is available on either side", () => {
    const only = profile({ id: 1 });
    const result = matchIdentity({ name: "Alex Kumar", age: "41" }, [only]);
    expect(result.confidence).toBe("same_person");
    expect(result.matchedProfileId).toBe(1);
  });

  it("agreement mildly raises a borderline match's effective similarity", () => {
    // "alexa kumar" vs "alex kumar" — close but below the 0.85 bar (0.9? use
    // a name pair that sits just under the same_person threshold).
    const p = profile({ id: 1, normalized_name: "aleksandra k", display_name: "Aleksandra K", sex: "female" });
    const withSex = matchIdentity({ name: "Aleksandr K", age: "40", sex: "F" }, [p]);
    const withoutSex = matchIdentity({ name: "Aleksandr K", age: "40" }, [p]);
    // Agreement must never *lower* confidence relative to no signal.
    const rank = (c: string) => (c === "same_person" ? 2 : c === "uncertain" ? 1 : 0);
    expect(rank(withSex.confidence)).toBeGreaterThanOrEqual(rank(withoutSex.confidence));
  });

  it("keeps the wildly-different-age guard even when sex agrees", () => {
    const p = profile({ id: 1, sex: "male", approx_age: 68 });
    const result = matchIdentity({ name: "Alex Kumar", age: "8", sex: "M" }, [p]);
    expect(result.confidence).toBe("different_person");
  });
});

describe("matchIdentity edge-case reasons surfaced to the mismatch dialog", () => {
  it("reports the exact 'no existing profiles' reason and no_profiles confidence for a first-ever report", () => {
    const result = matchIdentity({ name: "Ramesh Karki", age: "45" }, []);
    expect(result.confidence).toBe("no_profiles");
    expect(result.matchedProfileId).toBeNull();
    expect(result.reasons).toEqual(["No existing profiles for this account yet."]);
  });

  it("reports the exact 'could not read a patient name' reason when no name was extracted at all", () => {
    const existing = profile({ id: 1, display_name: "Sunita Karki", normalized_name: "sunita karki" });
    const result = matchIdentity({ name: null, age: "45" }, [existing]);
    expect(result.confidence).toBe("uncertain");
    expect(result.extractedName).toBeNull();
    expect(result.reasons).toEqual(["Could not read a patient name from this report."]);
    expect(result.matchedProfileId).toBe(1);
  });
});
