/**
 * Background analysis processor + sweep.
 *
 * Signup and report creation never wait on this — a report can be saved with
 * analysis_status="queued" and this module fills in the analysis afterward,
 * with retries, so a full AI-provider outage delays a patient's explanation
 * instead of ever blocking their account or losing their upload.
 */

import { analyzeMedicalReport } from "../analyze.js";
import {
  getReportForAnalysis,
  markReportProcessing,
  markReportComplete,
  markReportFailedAttempt,
  getSweepableReportIds,
  tryAcquireSweepLock,
  releaseSweepLock,
  MAX_ANALYSIS_ATTEMPTS,
} from "../storage.js";
import { saveReportFindings } from "../storage.js";
import type { ProviderId } from "../ai/circuitBreaker.js";
import { resolveProfileForNewReport } from "../lib/profileAssignment.js";
import { creditWallet } from "../credits/wallet.js";
import { ACTION_COST } from "../credits/pricing.js";
import { consentStillActive, consentPermitsChild, privacyLock } from "../privacy/consent.js";
import { payloadContainsChild } from "../../shared/privacyEligibility.js";
import { getOwnedProfile } from "../storage.js";

class GuardianEligibilityError extends Error {}

const SWEEP_BATCH_SIZE = 20;

/** Process one queued (or stuck-processing) report. Safe to call more than
 * once for the same id — it re-checks status/attempts before doing any work. */
export async function processReportAnalysis(reportId: string): Promise<void> {
  const initial = await getReportForAnalysis(reportId);
  if (!initial?.user_id) return;
  const release = await privacyLock(`privacy:user:${initial.user_id}`);
  try {
    await processWithConsent(reportId);
  } finally { await release(); }
}

async function processWithConsent(reportId: string): Promise<void> {
  const report = await getReportForAnalysis(reportId);
  if (!report) return;
  if (!await consentStillActive(report.processing_consent_id)) return;
  if (report.analysis_status === "complete" || report.analysis_status === "failed") return;
  if (!report.analysis_raw_text?.trim()) {
    // Nothing to analyze (shouldn't happen for a queued row) — fail it
    // rather than looping forever on an empty input. Claim ownership first
    // (same as the main path below) so the lease-token check inside
    // markReportFailedAttempt has a real, current attempts value to match;
    // forceFailed skips the "attempts >= MAX" requirement since we already
    // know this report can never succeed.
    const attempts = await markReportProcessing(reportId);
    if (attempts === null) return;
    const { status, transitioned } = await markReportFailedAttempt(reportId, attempts, "No extracted text was stored for this report.", { forceFailed: true });
    if (status === "failed" && transitioned && report.user_id) {
      await creditWallet(report.user_id, ACTION_COST.extra_report, "refund", reportId, undefined, "extra_report").catch((refundError) =>
        console.error(`[analysis-queue] failed to refund extra_report credit for ${reportId}:`, refundError),
      );
    }
    return;
  }

  const attempts = await markReportProcessing(reportId);
  if (attempts === null) {
    // Lost the race to a concurrent/replayed processor (immediate
    // fire-and-forget vs. the sweep cron) that already finalized this
    // report as "complete" or "failed" — nothing left to do, and critically
    // nothing left to *refund*: re-running analysis here would only
    // resurrect a terminal report and risk a second refund for the same
    // charge.
    return;
  }

  try {
    const profile = report.profile_id && report.user_id ? await getOwnedProfile(report.profile_id, report.user_id) : null;
    if (payloadContainsChild({ patientAge: report.patient_age, extractedText: report.analysis_raw_text, approxAge: profile?.approx_age }) &&
        !await consentPermitsChild(report.processing_consent_id, report.profile_id)) {
      throw new GuardianEligibilityError("Verified guardian permission is required; child processing is paused.");
    }
    const providerRef: { provider?: ProviderId } = {};
    const results = await analyzeMedicalReport(
      report.analysis_raw_text,
      report.file_type,
      report.analysis_is_image_based,
      report.preferred_language || "English",
      providerRef,
    );

    if (payloadContainsChild(results) && !await consentPermitsChild(report.processing_consent_id, report.profile_id)) {
      throw new GuardianEligibilityError("Analysis identified a child; results discarded pending verified guardian permission.");
    }
    if (!results.findings || results.findings.length === 0) {
      throw new Error("No medical parameters were found in that report.");
    }

    // Identity Guard: the queued path only learns the patient's name/age once
    // analysis finishes, so profile resolution happens here rather than at
    // upload time (contrast with the immediate /api/reports path).
    let profileId: number | null = null;
    let identityReview: Record<string, unknown> | null = null;
    if (report.user_id) {
      const resolution = await resolveProfileForNewReport(report.user_id, results.patientName, results.patientAge, results.patientSex);
      profileId = resolution.profileId;
      identityReview = resolution.identityReview;
    }

    const won = await markReportComplete(reportId, attempts, results, results.keyInsights, providerRef.provider, {
      patient_name: results.patientName,
      patient_age: results.patientAge,
      report_date: normalizeReportDate(results.reportDate),
      lab_provider: results.labProvider,
      referred_by_doctor: results.referredByDoctor,
      ai_accuracy_percentage: results.aiAccuracy,
      profile_id: profileId,
      identity_review: identityReview,
    });
    if (!won) {
      // Another processor already finalized this report (e.g. it failed
      // terminally and was refunded) before this one finished its AI call.
      // Persisting findings now would silently deliver a "free" analysis on
      // a report the ledger already refunded — skip it.
      console.warn(`[analysis-queue] report=${reportId} finished analysis but lost ownership race (attempt ${attempts}) — discarding result`);
      return;
    }
    await saveReportFindings(results.findings, reportId);
    console.log(`[analysis-queue] report=${reportId} complete via provider=${providerRef.provider ?? "unknown"} (attempt ${attempts})`);
  } catch (err: any) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[analysis-queue] report=${reportId} attempt ${attempts} failed:`, message);
    const { status, transitioned } = await markReportFailedAttempt(reportId, attempts, message, { forceFailed: err instanceof GuardianEligibilityError });
    if (status === "failed" && transitioned && report.user_id) {
      // Terminal failure: this report was already charged one extra_report
      // credit when it was queued (see POST /reports/queue-pending), and it
      // will never be retried again past this point — the patient must not
      // be left having paid for an analysis they'll never receive. The
      // status guard at the top of this function (return early once
      // analysis_status is "complete"/"failed") makes this refund run at
      // most once per report: a report can only transition into "failed"
      // through this one code path, one time.
      await creditWallet(report.user_id, ACTION_COST.extra_report, "refund", reportId, undefined, "extra_report").catch((refundError) =>
        console.error(`[analysis-queue] failed to refund extra_report credit for ${reportId}:`, refundError),
      );
    }
  }
}

function normalizeReportDate(date: string | undefined): string | null {
  if (!date) return null;
  const parsed = new Date(date);
  return isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}

/**
 * Picks up any queued (or stalled-processing) reports and runs them, one at a
 * time to stay within provider rate limits. Guarded by a Postgres advisory
 * lock so only one instance runs a sweep at a time if deployed with more than
 * one Autoscale instance.
 */
export async function sweepQueuedAnalyses(): Promise<void> {
  const locked = await tryAcquireSweepLock();
  if (!locked) {
    console.log("[analysis-queue] sweep skipped — another instance holds the lock");
    return;
  }
  try {
    const ids = await getSweepableReportIds(SWEEP_BATCH_SIZE);
    if (ids.length === 0) return;
    console.log(`[analysis-queue] sweep picking up ${ids.length} report(s)`);
    for (const id of ids) {
      await processReportAnalysis(id).catch((err) =>
        console.error(`[analysis-queue] sweep: unhandled error for report=${id}:`, err),
      );
    }
  } finally {
    await releaseSweepLock().catch((err) =>
      console.error("[analysis-queue] failed to release sweep lock:", err),
    );
  }
}
