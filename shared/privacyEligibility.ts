/** Default-deny mutations: newly added health routes cannot silently omit
 * consent. Exceptions are deliberately limited to account/security, billing,
 * non-patient glossary administration and selecting an existing view. */
export function requiresProcessingConsent(method: string, path: string, body?: unknown): boolean {
  if (!["POST", "PUT", "PATCH"].includes(method.toUpperCase())) return false;
  if (/^\/auth\/(?:signin|signout|forgot-password|reset-password)$/.test(path)) return false;
  if (/^\/credits\/(?:orders|confirm|spend)$/.test(path)) return false;
  if (method.toUpperCase() === "POST" && path === "/admin/glossary") return false;
  if (method.toUpperCase() === "PATCH" && path === "/profiles/active") return false;
  if (method.toUpperCase() === "PATCH" && path === "/diet-charts/email-reminders" &&
      typeof body === "object" && body !== null && (body as { enabled?: unknown }).enabled === false) return false;
  return true;
}

const normalize = (key: string) => key.replace(/[_\s-]/g, "").toLowerCase();
const unitKeys = /^(?:(?:patient|subject|approx)?age)?(?:unit|units|uom)$/;
function objectUnits(value: object): unknown[] {
  return Object.entries(value).filter(([key, unit]) => unitKeys.test(normalize(key)) && unit != null).map(([, unit]) => unit);
}
function canonicalUnit(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const unit = value.trim().toLowerCase().replace(/\.$/, "");
  if (/^(years?|yrs?|y|yo|y\/o)$/.test(unit)) return "y";
  if (/^(months?|mos?|m)$/.test(unit)) return "m";
  if (/^(weeks?|wks?|w)$/.test(unit)) return "w";
  if (/^(days?|d)$/.test(unit)) return "d";
  return null;
}
function interpretAge(value: unknown, adjacentUnits: unknown[] = []): { years: number | null; ambiguous: boolean } {
  if (value == null) return { years: null, ambiguous: false };
  if (typeof value === "object") {
    if (Array.isArray(value)) return { years: null, ambiguous: true };
    const fields = Object.fromEntries(Object.entries(value).map(([k, v]) => [normalize(k), v]));
    const scalar = fields.value ?? fields.amount;
    if (scalar == null || typeof scalar === "object") return { years: null, ambiguous: true };
    return interpretAge(scalar, [...adjacentUnits, ...objectUnits(value)]);
  }
  if (typeof value !== "number" && typeof value !== "string") return { years: null, ambiguous: true };
  const text = String(value).trim().replace(/\s+old$/i, "");
  // Missing/unknown age is not evidence of childhood; the uploader's explicit
  // adult declaration still applies. Malformed numeric ages/units do not.
  if (/^(?:unknown|n\/a|not available)?$/i.test(text)) return { years: null, ambiguous: false };
  const match = text.match(/^(\d+(?:\.\d+)?)\s*([a-z/.]+)?$/i);
  if (!match) return { years: null, ambiguous: true };
  const units = [...adjacentUnits, ...(match[2] ? [match[2]] : [])].map(canonicalUnit);
  if (units.some(unit => unit === null) || new Set(units).size > 1) return { years: null, ambiguous: true };
  const divisor = ({ y: 1, m: 12, w: 365.25 / 7, d: 365.25 } as Record<string, number>)[units[0] ?? "y"];
  const years = Number(match[1]) / divisor;
  return { years, ambiguous: !Number.isFinite(years) };
}
export function ageInYears(value: unknown): number | null {
  const age = interpretAge(value);
  return age.ambiguous ? null : age.years;
}

export function textContainsChildAge(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const age = value.match(/\b(?:patient[\s_]*)?age\s*(?:\/\s*sex)?\s*[:=-]?\s*(\d+(?:\.\d+)?\s*(?:years?|yrs?|y\b|months?|mos?|m\b|weeks?|wks?|days?)?)/i);
  const years = ageInYears(age?.[1]);
  return years !== null && years < 18;
}

/** Inspect structured demographics at every nesting level, not just a
 * single OCR pattern. Oversized/deep payloads fail closed instead of skipping
 * the unseen remainder. No report contents are logged or retained here. */
export function payloadContainsChild(value: unknown): boolean {
  const pending: Array<{ value: unknown; depth: number; ageUnits: unknown[] }> = [{ value, depth: 0, ageUnits: [] }];
  let visited = 0;
  while (pending.length) {
    if (++visited > 100_000) throw new Error("Privacy eligibility payload is too complex");
    const item = pending.pop()!;
    if (item.depth > 64) throw new Error("Privacy eligibility payload is too deep");
    if (!item.value || typeof item.value !== "object") continue;
    const adjacentUnits = [...item.ageUnits, ...objectUnits(item.value)];
    const descendantAgeUnits = [...item.ageUnits, ...Object.entries(item.value)
      .filter(([key, unit]) => /^(?:patient|subject|approx)?age(?:unit|units|uom)$/.test(normalize(key)) && unit != null)
      .map(([, unit]) => unit)];
    for (const [key, field] of Object.entries(item.value)) {
      const normalized = normalize(key);
      const ageField = normalized.match(/^(?:patient|subject|approx)?age(?:in)?(years?|months?|weeks?|days?|value)?$/);
      if (ageField) {
        const intrinsicUnit = ageField[1] && ageField[1] !== "value" ? [ageField[1]] : [];
        const age = interpretAge(field, [...adjacentUnits, ...intrinsicUnit]);
        // Ambiguous ages are ineligible while independent guardian checks are
        // unavailable; never silently interpret an unknown unit as years.
        if (age.ambiguous || (age.years !== null && age.years < 18)) return true;
      }
      if (["ischild", "isminor"].includes(normalized) && field === true) return true;
      if (["extractedtext", "analysisrawtext", "inputtext"].includes(normalized) && textContainsChildAge(field)) return true;
      if (field && typeof field === "object") pending.push({ value: field, depth: item.depth + 1, ageUnits: descendantAgeUnits });
    }
  }
  return false;
}
