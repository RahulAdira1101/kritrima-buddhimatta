// Pay-per-use credits — locked-content redaction (CREDIT-SYSTEM-IMPLEMENTATION).
// Single choke point for stripping paid finding fields before a report ever
// reaches the client. Blurring real data client-side is inspectable in dev
// tools — that's a suggestion, not a paywall — so the server must never send
// `cause` / `diet` / `risks` / `futureAnalysis` for a report that isn't
// unlocked. `severity`/`status`, the plain-language `explanation`, and
// `precautions` always stay free per the free-tier guardrail.
import { CREDITS_ENABLED } from "./featureFlags.js";

export interface LockableFinding {
  cause?: string;
  diet?: string[];
  risks?: string[];
  futureAnalysis?: string;
  [key: string]: unknown;
}

export function redactFinding<T extends LockableFinding>(finding: T, insightsUnlocked: boolean): T & { locked: boolean } {
  // Credits are hidden for now (see featureFlags.ts) — nothing should be
  // paywalled while they're off, regardless of a report's stored
  // insights_unlocked flag.
  if (!CREDITS_ENABLED || insightsUnlocked) return { ...finding, locked: false };
  const { cause: _cause, diet: _diet, risks: _risks, futureAnalysis: _futureAnalysis, ...free } = finding;
  return { ...(free as T), locked: true };
}

/** Applies redaction to every finding inside an already-decrypted
 * `analysis_data` blob (the shape returned by getHealthReportById /
 * getHealthReportsByEmailAndProfile), based on the report's own
 * `insights_unlocked` flag. Never mutates the input. */
export function redactReportInsights<R extends { analysis_data?: any; insights_unlocked?: boolean }>(report: R): R {
  const findings = report.analysis_data?.findings;
  if (!Array.isArray(findings)) return report;
  return {
    ...report,
    analysis_data: {
      ...report.analysis_data,
      findings: findings.map((f: LockableFinding) => redactFinding(f, !!report.insights_unlocked)),
    },
  };
}
