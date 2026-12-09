/**
 * Weekly cron job — sends a diet check-in email every Monday at 8 AM
 * to every patient who has a saved diet chart with an email address on file.
 *
 * The "Remind Me" button in the UI calls POST /api/weekly-checkin directly
 * and remains fully functional as an on-demand trigger.
 */

import cron from "node-cron";
import { getAllDietChartsWithEmail, getDietProgress, updateLastCheckinSentAt } from "./storage.js";
import { sendWeeklyCheckinEmail } from "./email.js";
import { sweepQueuedAnalyses } from "./queue/analysisQueue.js";
import { checkModelHealth } from "./ai/checkModelHealth.js";
import { failStuckTranslationTasks } from "./storage.js";
import { pool } from "./db.js";
import { privacyLock } from "./privacy/consent.js";
import { temporaryRetention } from "./privacy/retention.js";
import { runInactivityWarnings } from "./privacy/inactivityWarnings.js";

// Milestone definitions that match the frontend tracker
const MILESTONE_DEFS = [
  { id: "week1",      label: "Week 1",     sublabel: "First steps & initial adjustment",   icon: "🌱" },
  { id: "weeks2to4",  label: "Weeks 2–4",  sublabel: "Building healthy daily habits",      icon: "📈" },
  { id: "months2to3", label: "Months 2–3", sublabel: "Follow-up blood tests scheduled",    icon: "🔬" },
  { id: "longTerm",   label: "6+ Months",  sublabel: "Target levels achieved — celebrate!", icon: "🏆" },
];

export async function runWeeklyCheckins(): Promise<void> {
  console.log("[cron] Running weekly diet check-in job…");

  let charts;
  try {
    charts = await getAllDietChartsWithEmail();
  } catch (err) {
    console.error("[cron] Failed to fetch diet charts:", err);
    return;
  }

  const chartsWithEmail = charts.filter((c) => c.patient_email?.trim());
  console.log(`[cron] Found ${chartsWithEmail.length} patient(s) with a diet chart and email`);

  let sent = 0;
  let failed = 0;

  const SIX_DAYS_MS = 6 * 24 * 60 * 60 * 1000;
  const now = Date.now();

  for (const chart of chartsWithEmail) {
    // Skip if an email was already sent within the last 6 days (duplicate-send guard)
    if (chart.last_checkin_sent_at && now - chart.last_checkin_sent_at.getTime() < SIX_DAYS_MS) {
      console.log(`[cron] Skipping chart ${chart.id} — already sent recently`);
      continue;
    }

    let release: (() => Promise<void>) | undefined;
    try {
      const owner = await pool.query("SELECT id FROM users WHERE lower(email)=lower($1)", [chart.patient_email]);
      if (!owner.rows[0]) continue;
      release = await privacyLock(`privacy:user:${owner.rows[0].id}`);
      const allowed = await pool.query(
        `SELECT u.id FROM users u JOIN health_reports r ON r.user_id=u.id
         JOIN diet_charts d ON d.report_id=r.id
         WHERE u.id=$1 AND d.id=$2 AND u.email_reminders_enabled=true
         AND u.reminder_opted_in_at IS NOT NULL AND d.email_reminders_enabled=true
         AND EXISTS (SELECT 1 FROM privacy_consents c WHERE c.user_id=u.id AND c.withdrawn_at IS NULL AND c.version=$3)`,
        [owner.rows[0].id, chart.id, "2026-10-17"],
      );
      if (!allowed.rowCount) continue;
      const email = chart.patient_email as string;
      const patientName = chart.patient_name || "Patient";

      // Fetch real milestone progress from the database
      const progressRecord = await getDietProgress(email).catch(() => null);
      const milestones: Record<string, { completed: boolean; completedAt: string | null; note: string }> =
        (progressRecord?.milestones as any) ?? {};

      // Use saved start date if available, otherwise fall back to chart creation date
      const startDateStr = progressRecord?.start_date ?? chart.created_at?.toISOString().slice(0, 10) ?? new Date().toISOString().slice(0, 10);
      const startDateObj = new Date(startDateStr);
      const startDate = startDateObj.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
      const daysSinceStart = Math.max(
        0,
        Math.floor((Date.now() - startDateObj.getTime()) / (1000 * 60 * 60 * 24))
      );

      // Build completed milestones list from real DB data
      const completedMilestones = MILESTONE_DEFS
        .filter((m) => milestones[m.id]?.completed)
        .map((m) => ({
          label: m.label,
          icon: m.icon,
          completedAt: milestones[m.id]?.completedAt ?? null,
          note: milestones[m.id]?.note ?? "",
        }));
      const completedCount = completedMilestones.length;

      // Next milestone = first incomplete one in order
      const nextMilestoneDef = MILESTONE_DEFS.find((m) => !milestones[m.id]?.completed);
      const nextMilestone = nextMilestoneDef
        ? { label: nextMilestoneDef.label, sublabel: nextMilestoneDef.sublabel, icon: nextMilestoneDef.icon }
        : null;

      const result = await sendWeeklyCheckinEmail(email, patientName, {
        completedCount,
        totalMilestones: MILESTONE_DEFS.length,
        nextMilestone,
        startDate,
        daysSinceStart,
        completedMilestones,
      });

      if (result.success) {
        sent++;
        console.log(`[cron] Sent check-in for chart ${chart.id}`);
        await updateLastCheckinSentAt(chart.id, new Date()).catch((err) =>
          console.warn(`[cron] Could not update last_checkin_sent_at for chart ${chart.id}:`, err)
        );
      } else {
        failed++;
        console.warn(`[cron] Check-in delivery failed for chart ${chart.id}`);
      }
    } catch (err) {
      failed++;
      console.error(`[cron] Error processing chart ${chart.id}:`, err);
    } finally { if (release) await release(); }
  }

  console.log(`[cron] Weekly check-in job complete — sent: ${sent}, failed: ${failed}`);
}

/**
 * Schedule: every Monday at 08:00 server time (cron: "0 8 * * 1").
 * The job starts automatically when this module is imported.
 */
export function startWeeklyCheckinCron(): void {
  cron.schedule("15 * * * *", () => {
    // Missing configuration blocks delivery; this never deletes accounts.
    // Do not touch schema or contact providers while the feature is disabled.
    if (process.env.RETENTION_WARNINGS_ENABLED !== "true") return;
    runInactivityWarnings().catch(() => console.error("[privacy] inactivity warning job failed; no deletion attempted"));
  });
  // Dry run reviewed before enabling this narrowly scoped cleanup: only
  // post-remediation, provenance-tagged temporary rows/files are eligible.
  // No legacy files, saved reports or accounts are deleted by this job.
  cron.schedule("17 * * * *", () => {
    temporaryRetention(true).catch(() => console.error("[privacy] temporary cleanup failed; retry next hour"));
  });
  cron.schedule("0 8 * * 1", () => {
    runWeeklyCheckins().catch((err) =>
      console.error("[cron] Unhandled error in weekly check-in job:", err)
    );
  });
  console.log("[cron] Weekly diet check-in job scheduled (every Monday 08:00)");
}

/**
 * Sweeps up any report analyses that got queued (a signup happened while
 * every AI provider was at capacity, or the process restarted mid-analysis)
 * and retries them. Runs every 2 minutes — frequent enough that a patient's
 * explanation shows up soon after a provider recovers, cheap enough to poll
 * at when there's usually nothing queued.
 */
export function startAnalysisQueueSweepCron(): void {
  cron.schedule("*/2 * * * *", () => {
    sweepQueuedAnalyses().catch((err) =>
      console.error("[cron] Unhandled error in analysis queue sweep:", err)
    );
  });
  console.log("[cron] Analysis queue sweep scheduled (every 2 minutes)");
}

/**
 * Stuck-task safety net for the /api/translate async task pattern: a
 * "processing" row older than 60s (process restarted mid-call) is marked
 * failed rather than left to poll forever — the client's own poll loop
 * already gives up after ~36s, so nothing is watching it anyway. Same
 * 2-minute cadence as the analysis queue sweep.
 */
export function startTranslationTaskSweepCron(): void {
  cron.schedule("*/2 * * * *", () => {
    failStuckTranslationTasks().catch((err) =>
      console.error("[cron] Unhandled error in translation task sweep:", err)
    );
  });
  console.log("[cron] Translation task sweep scheduled (every 2 minutes)");
}

/**
 * Weekly early-warning check for Groq model deprecations (see
 * server/ai/checkModelHealth.ts). Runs at boot too (server/index.ts) so a
 * deprecation that lands between deploys is caught within a week, not
 * discovered as a mystery 500 across every AI feature at once.
 */
export function startModelHealthCron(): void {
  cron.schedule("0 9 * * 1", () => {
    checkModelHealth().catch((err) =>
      console.error("[cron] Unhandled error in model health check:", err)
    );
  });
  console.log("[cron] Groq model health check scheduled (every Monday 09:00)");
}
