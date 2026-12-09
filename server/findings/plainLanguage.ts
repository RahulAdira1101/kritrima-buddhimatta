/**
 * Plain-language headline generation for categorical/descriptive findings
 * (e.g. imaging results like "Diffuse disc bulge indenting anterior thecal
 * sac..."). See attached_assets/FINDING-CARD-PLAIN-LANGUAGE.md.
 *
 * This ONLY translates language. It never decides severity — `band` and its
 * one-line message continue to come entirely from server/lib/severity.ts and
 * the static BAND_META table on the client. A plain-language rewrite must
 * never be the thing deciding how urgent something is.
 *
 * Tier 1 (light model) per AI-TASK-ORCHESTRATION: this rephrases a finding
 * that's already been established elsewhere, it does not make a new clinical
 * judgment.
 */
import { callGroq } from "../ai/model.js";
import { trackJargonGaps } from "./jargonGaps.js";

const PLAIN_LANGUAGE_PROMPT = `You translate a radiology or lab finding into plain language for a patient with no medical background, in India, who may be highly educated but unfamiliar with medical terminology.

Rules:
- No jargon. If a body part has a common name, use it (e.g. "the space where nerves travel" instead of "neural foramen").
- One short headline (under 12 words) stating what's happening, in plain terms.
- 1-3 short sentences explaining what it means and why it matters, still jargon-free.
- Do not include severity, urgency, or a recommendation — that comes from elsewhere in the system.
- Do not soften or omit what the finding actually says — translate it, don't downplay it.

Return ONLY valid JSON: { "headline": string, "explanation": string }`;

export interface PlainLanguageResult {
  headline: string;
  explanation: string;
}

export async function generatePlainLanguage(
  technicalFinding: string,
  location: string,
): Promise<PlainLanguageResult> {
  // Scan for jargon terms not yet in the glossary (non-blocking, non-throwing)
  trackJargonGaps(technicalFinding);

  const raw = await callGroq({
    task: "finding_plain_language",
    system: PLAIN_LANGUAGE_PROMPT,
    user: JSON.stringify({ technicalFinding, location }),
  });
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed.headline !== "string") {
    throw new Error("finding_plain_language: model did not return a headline");
  }
  return { headline: parsed.headline, explanation: parsed.explanation || "" };
}
