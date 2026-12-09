import express from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import { encryptFileWithHeader, isEncryptedUpload, migrateLegacyUploads, readLegacyUpload, sendDecryptedFile } from "./fileCrypto.js";
import { analyzeMedicalReport } from "./analyze.js";
import {
  saveHealthReport,
  saveReportFindings,
  getHealthReports,
  getHealthReportsByEmail,
  getHealthReportById,
  deleteHealthReport,
  createAppointment,
  getAppointments,
  updateAppointmentStatus,
  emailExists,
  createPasswordResetToken,
  getPasswordResetToken,
  markTokenUsed,
  saveDietChart,
  getDietChartByReportId,
  getDietProgress,
  saveDietProgress,
  updateDietChartEmailRemindersByEmail,
  getDietChartEmailRemindersByEmail,
  getAppointmentById,
  getHealthReportByFileUrl,
  linkReportsToUser,
  consumePasswordResetToken,
  getSimulationRunForOwner,
  getSimulationRunsByUserId,
  upsertSimulationRun,
  type SimulationRunPatch,
  createPatientProfile,
  getProfilesByUserId,
  getOwnedProfile,
  dismissMixedWarning,
  updatePatientProfile,
  getHealthReportsByEmailAndProfile,
  getUnassignedReportsByUserId,
  assignReportToProfile,
  getCachedTranslation,
  setCachedTranslation,
  createTranslationTask,
  getTranslationTask,
  markTranslationTaskProcessing,
  markTranslationTaskComplete,
  markTranslationTaskFailed,
} from "./storage.js";
import { normalizeName } from "./lib/identityMatch.js";
import { resolveProfileForNewReport } from "./lib/profileAssignment.js";
import { createUser, findUserByEmail, normaliseEmail, setUserPassword, verifyPassword } from "./auth.js";
import { sendPasswordResetEmail, sendFollowUpReminderEmail, sendDietChartEmail, sendWeeklyCheckinEmail } from "./email.js";
import { insertAppointmentSchema } from "../shared/schema.js";
import { generateRoundsSafe } from "./simulation/generateRounds.js";
import { buildSimChatSystemPrompt } from "./simulation/chatPrompt.js";
import { normalizeTurningPoints } from "./simulation/reportPostProcess.js";
import { resolveSimTotalRounds } from "../shared/simulationConfig.js";
// The emailed diet chart is the same document the patient can download from
// DietChartModal, so it reads the palette and type stacks from the same tokens
// instead of restating hexes that then drift apart.
import { PRINT_COLOR, PRINT_FONT } from "../src/lib/pdfBrand.js";

/** Authoritative round count: override via SIM_TOTAL_ROUNDS env var (positive integer, 1–500). */
const SIM_TOTAL_ROUNDS = resolveSimTotalRounds(process.env.SIM_TOTAL_ROUNDS);
import { callGroq, type Task } from "./ai/model.js";
import { isBudgetExhaustedError } from "./ai/circuitBreaker.js";
import { getCachedAnalysis, putCachedAnalysis } from "./storage.js";
import { processReportAnalysis } from "./queue/analysisQueue.js";
import { createHash } from "node:crypto";
import { bindPrivacyAccount, ownerKey, privacyLock, lockKey, consentStillActive, consentPermitsChild } from "./privacy/consent.js";
import { payloadContainsChild } from "../shared/privacyEligibility.js";
import { eraseOwnedData } from "./privacy/erasure.js";
import { GUARDIAN_VERIFICATION_READY } from "./privacy/policy.js";
import { pool } from "./db.js";
import { getTopJargonGaps, getJargonGapTotal } from "./findings/jargonGaps.js";
import { GLOSSARY } from "./findings/glossary.js";
import { addGlossaryEntry } from "./findings/glossaryAdmin.js";
import { getBalance, ensureWallet, spendCredits, creditWallet } from "./credits/wallet.js";
import { createOrder as createDemoOrder, confirmOrder as confirmDemoOrder } from "./credits/demoPayments.js";
import { costForAction, CREDIT_PACKS, ACTION_COST } from "./credits/pricing.js";
import { issueQuote, redeemQuote } from "./credits/quotes.js";
import { redactReportInsights } from "./credits/reportLock.js";
import { recordRetentionActivity } from "./privacy/retentionActivity.js";
import { CREDITS_ENABLED } from "./credits/featureFlags.js";
import { db } from "./db.js";
import { healthReports, creditTransactions } from "../shared/schema.js";
import { eq, and } from "drizzle-orm";

declare module "express-session" {
  interface SessionData {
    email: string;
    userId: number;
    // Which family profile the patient is currently viewing/uploading as.
    // Unset until they explicitly switch (or a mismatch dialog resolves) —
    // getActiveProfileId() falls back to the account's primary profile.
    activeProfileId?: number;
  }
}

const router = express.Router();

function normalizeReportDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const date = value.trim();
  if (!date || /^(not available|not specified|n\/a|unknown)$/i.test(date)) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`))
    ? date
    : null;
}

// ── Auth middleware ───────────────────────────────────────────────────────────
function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!req.session?.email) {
    return res.status(401).json({ error: "Authentication required" });
  }
  next();
}

/**
 * Gate for reviewer-only tooling (jargon-gap review, glossary promotion).
 * There is no role/permission column on `users` — access is controlled by
 * an explicit allowlist of emails in the ADMIN_EMAILS env var
 * (comma-separated, case-insensitive). Unset or empty means nobody is an
 * admin — a signed-in patient account must never pass this check just
 * because `requireAuth` does.
 */
function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!req.session?.email) {
    return res.status(401).json({ error: "Authentication required" });
  }
  const adminEmails = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (!adminEmails.includes(req.session.email.toLowerCase())) {
    return res.status(403).json({ error: "Admin access required" });
  }
  next();
}

// ── Patient Identity Guard ───────────────────────────────────────────────────

/** The profile the patient is currently acting as. Falls back to the
 * account's primary profile (or its first profile, for the rare account
 * whose "self" profile predates the is_primary flag) when nothing has been
 * explicitly selected yet — never silently defaults to "no filter". */
async function getActiveProfileId(req: express.Request): Promise<number | null> {
  const userId = req.session.userId;
  if (!userId) return null;
  if (req.session.activeProfileId) {
    const owned = await getOwnedProfile(req.session.activeProfileId, userId);
    if (owned) return owned.id;
    // Stale/foreign id left over in the session — fall through to the default.
  }
  // Read paths must not backfill health-derived profiles after withdrawal.
  // Explicit, consented report/profile writes perform new profile creation.
  const profiles = await getProfilesByUserId(userId);
  return profiles[0]?.id ?? null;
}


// ── Shared Groq helper ───────────────────────────────────────────────────────
// Thin wrapper over the central router. Callers pass a `task` so the model,
// token ceiling, and usage logging are chosen in one place (server/ai/model.ts)
// rather than hardcoded per call site.
async function callClaude(
  task: Task,
  systemPrompt: string,
  userContent: string,
  extraMessages: Array<{ role: "user" | "assistant"; content: string }> = [],
  jsonMode = true,
  maxTokens?: number,
): Promise<string> {
  return callGroq({ task, system: systemPrompt, user: userContent, extraMessages, jsonMode, maxTokens });
}

/**
 * Convert a raw AI-provider error (Groq/OpenAI rate limits, quota exhaustion,
 * invalid keys, etc.) into a short, professional message safe to show a
 * patient. Never forward provider internals — organization IDs, token
 * counts, billing links — to the client; log the raw error server-side only.
 */
export function friendlyAiError(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  const text = raw.toLowerCase();
  if (text.includes("api key") || text.includes("invalid_api_key") || text.includes("unauthorized")) {
    return "Our AI service is temporarily unavailable. Please try again shortly.";
  }
  // Checked before the generic rate-limit branch below: an exhausted credit
  // balance (Anthropic's "credit balance is too low", OpenAI's
  // insufficient_quota, or a billing-disabled account) doesn't contain the
  // words "rate limit" or "429", so it used to fall through to the generic
  // `fallback` string with no indication the request failed because of AI
  // availability at all — a patient would read "Failed to analyze report"
  // and reasonably assume their file was the problem.
  if (isOutOfCreditError(error)) {
    return "Our AI service has run out of usage credits and is temporarily unavailable. Please try again later.";
  }
  if (text.includes("rate limit") || text.includes("429") || text.includes("tokens per day") || text.includes("quota")) {
    return "Our AI service is experiencing high demand right now. Please try again in a few minutes.";
  }
  if (text.includes("timeout") || text.includes("timed out") || text.includes("econnreset") || text.includes("fetch failed")) {
    return "Our AI service took too long to respond. Please try again.";
  }
  return fallback;
}

/** True when an AI-provider error means an exhausted credit balance or a
 * billing-disabled account, whether it came directly from `isBudgetExhaustedError`
 * (Groq/Anthropic SDK error shape) or bubbled up wrapped in the gateway's own
 * "All slots unavailable for task ..." message once every slot in the chain
 * has failed the same way. */
export function isOutOfCreditError(error: unknown): boolean {
  if (isBudgetExhaustedError(error)) return true;
  const raw = error instanceof Error ? error.message : String(error ?? "");
  return /credit balance is too low|insufficient[_ ]quota|out of credits?|billing|payment required/i.test(raw);
}

/** True for the class of AI errors that are about capacity/availability, not
 * about this specific request being invalid. Callers use this to decide
 * whether to queue the work for a background retry instead of failing the
 * whole request (and, for the signup flow, instead of blocking account
 * creation on an AI vendor being temporarily out of capacity). */
export function isTransientAiError(error: unknown): boolean {
  if (isOutOfCreditError(error)) return true;
  const raw = error instanceof Error ? error.message : String(error ?? "");
  const text = raw.toLowerCase();
  return (
    text.includes("rate limit") ||
    text.includes("429") ||
    text.includes("529") ||
    text.includes("tokens per day") ||
    text.includes("tokens per minute") ||
    text.includes("quota") ||
    text.includes("overloaded") ||
    text.includes("capacity") ||
    text.includes("circuit open") ||
    text.includes("every configured ai provider") ||
    text.includes("timeout") ||
    text.includes("timed out") ||
    text.includes("econnreset") ||
    text.includes("fetch failed")
  );
}

const uploadsDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

/** Must complete before the API begins accepting requests. */
export async function migrateLegacyUploadedReports(): Promise<number> {
  return migrateLegacyUploads(uploadsDir);
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const ext = path.extname(file.originalname);
    cb(null, `${unique}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ["application/pdf", "image/jpeg", "image/jpg", "image/png", "image/heic", "image/heif", "image/webp"];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("File type not allowed"));
    }
  },
});

router.post("/upload", upload.single("file"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded" });
  }
  try {
    // Multer writes to a temporary on-disk location; replace it atomically
    // with AES-256-GCM ciphertext before it is acknowledged to the client.
    await encryptFileWithHeader(req.file.path);
    await pool.query(
      "INSERT INTO private_uploads(filename,owner_key,user_id,consent_id) VALUES($1,$2,$3,$4)",
      [req.file.filename, ownerKey(req), req.session.userId ?? null, res.locals.processingConsent.id],
    );
    const fileUrl = `/api/files/${req.file.filename}`;
    res.json({ success: true, fileUrl, filePath: req.file.filename, fileName: req.file.originalname });
  } catch (error) {
    await fs.promises.unlink(req.file.path).catch(() => undefined);
    console.error("File encryption error:", error);
    res.status(500).json({ error: "Your report could not be securely stored." });
  }
});

router.get("/files/:filename", requireAuth, async (req, res) => {
  // Check ownership first (prevents file enumeration: avoid leaking which files exist)
  const fileUrl = `/api/files/${req.params.filename}`;
  const report = await getHealthReportByFileUrl(fileUrl);
  const temporary = !report ? await pool.query("SELECT filename FROM private_uploads WHERE filename=$1 AND user_id=$2", [req.params.filename, req.session.userId]) : null;
  if ((!report && !temporary?.rowCount) || (report && report.email?.toLowerCase() !== req.session.email)) {
    return res.status(403).json({ error: "Access denied" });
  }
  const filePath = path.join(uploadsDir, req.params.filename);
  // Guard against path traversal: resolved path must stay within uploadsDir
  const resolvedPath = path.resolve(filePath);
  const resolvedUploadsDir = path.resolve(uploadsDir);
  if (!resolvedPath.startsWith(resolvedUploadsDir + path.sep) && resolvedPath !== resolvedUploadsDir) {
    return res.status(400).json({ error: "Invalid filename" });
  }
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "File not found" });
  }
  try {
    res.type(report?.file_type === "pdf" ? "application/pdf" : "application/octet-stream");
    if (await isEncryptedUpload(filePath)) {
      await sendDecryptedFile(filePath, res);
    } else {
      // Legacy plaintext upload from before encryption was enabled:
      // serve it, then transparently migrate it to ciphertext at rest.
      const legacyContents = await readLegacyUpload(filePath);
      await encryptFileWithHeader(filePath);
      res.setHeader("Content-Length", legacyContents.length);
      res.end(legacyContents);
    }
  } catch (error) {
    console.error("File decryption error:", error);
    if (!res.headersSent) res.status(500).json({ error: "Unable to decrypt file" });
  }
});

router.delete("/files/:filename", requireAuth, async (req, res) => {
  const fileUrl = `/api/files/${req.params.filename}`;
  // Ownership check: only the report owner may delete the file
  const report = await getHealthReportByFileUrl(fileUrl);
  if (!report) {
    // No DB record — file may have been orphaned; deny deletion for safety
    return res.status(404).json({ error: "File not found" });
  }
  if (report.email?.toLowerCase() !== req.session.email) {
    return res.status(403).json({ error: "Access denied" });
  }
  const filePath = path.join(uploadsDir, req.params.filename);
  // Guard against path traversal
  const resolvedPath = path.resolve(filePath);
  const resolvedUploadsDir = path.resolve(uploadsDir);
  if (!resolvedPath.startsWith(resolvedUploadsDir + path.sep) && resolvedPath !== resolvedUploadsDir) {
    return res.status(400).json({ error: "Invalid filename" });
  }
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    res.json({ success: true });
  } catch (error) {
    console.error("File delete error:", error);
    res.status(500).json({ error: "Failed to delete file" });
  }
});

router.post("/analyze", async (req, res) => {
  const { extractedText, fileType, isImageBased, preferredLanguage } = req.body;
  if (!extractedText?.trim()) {
    return res.status(400).json({ error: "No text content provided" });
  }

  // Pricing: an already-authenticated caller is charged one extra_report
  // credit right here, before the AI runs — this is the only enforcement
  // point that can ever stop a *repeat* call, since POST /reports merely
  // persists a result this endpoint already produced. Charging (not just
  // checking) is what stops a signed-in user from calling this endpoint for
  // unlimited free analyses without ever saving a report. `spendCredits`
  // calls `ensureWallet` itself, so this works even for an account that was
  // created before a wallet row existed.
  //
  // A brand-new signup has no session yet when this runs, so it always
  // analyzes for free here — account creation can never be gated on
  // payment. `reportId` is generated now and handed back to the client so
  // that whichever save endpoint runs next (POST /reports or
  // /reports/queue-pending) can prove — via a matching spend transaction —
  // that this exact analysis was already paid for, instead of either
  // blindly trusting the caller's session state or charging a second time.
  // See the pricing comment on those routes for the other half of this.
  const userId = req.session.userId;
  const reportId = crypto.randomUUID();
  let charged = false;
  if (userId) {
    const spend = await spendCredits(userId, ACTION_COST.extra_report, "extra_report", reportId);
    if (!spend.ok) {
      return res.status(402).json({
        error: "You're out of free reports. Add credits to analyze another report.",
        actionType: "extra_report",
        required: ACTION_COST.extra_report,
        balance: spend.balance,
      });
    }
    charged = true;
  }

  try {
    // Content-addressed cache: identical report text + language yields an
    // identical analysis, so a re-upload or retry costs zero Groq tokens.
    // (The credit is still charged above — the patient still receives a
    // full analysis either way, cache hit or not.)
    const lang = preferredLanguage || "English";
    const contentHash = createHash("sha256")
      .update(`${ownerKey(req)}:${res.locals.processingConsent.id}:${lang}:${isImageBased ? "img" : "txt"}:${extractedText}`)
      .digest("hex");

    const cached = await getCachedAnalysis(contentHash);
    if (cached && payloadContainsChild(cached) && !await consentPermitsChild(res.locals.processingConsent.id)) {
      if (charged) {
        await creditWallet(userId!, ACTION_COST.extra_report, "refund", reportId, db, "extra_report");
        charged = false;
      }
      return res.status(403).json({ error: "This result concerns a child. Verified guardian permission is required.", code: "GUARDIAN_REQUIRED" });
    }
    if (cached) {
      console.log(`[groq] task=report_analysis cache=hit (0 tokens)`);
      return res.json({ ...cached, reportId });
    }

    const results = await analyzeMedicalReport(extractedText, fileType, isImageBased, preferredLanguage);
    if (payloadContainsChild(results) && !await consentPermitsChild(res.locals.processingConsent.id)) {
      if (charged) {
        await creditWallet(userId!, ACTION_COST.extra_report, "refund", reportId, db, "extra_report");
        charged = false;
      }
      return res.status(403).json({ error: "The report appears to concern a child. Results were not saved; guardian verification is required.", code: "GUARDIAN_REQUIRED" });
    }
    await putCachedAnalysis(contentHash, results, ownerKey(req), res.locals.processingConsent.id);
    res.json({ ...results, reportId });
  } catch (error) {
    const transient = isTransientAiError(error);
    // A *transient* failure sends the client to POST /reports/queue-pending
    // with this same reportId, which retries the analysis in the background
    // until it succeeds (or permanently fails, at which point it's
    // refunded there) — the credit charged above stays spent, so that
    // retry-to-completion isn't a second free attempt. A *permanent*
    // failure (bad file, no findings, etc.) will never be retried, so the
    // patient must not be left having paid for nothing.
    if (charged && !transient) {
      await creditWallet(userId!, ACTION_COST.extra_report, "refund", reportId, db, "extra_report").catch((refundError) =>
        console.error(`[analyze] failed to refund extra_report credit for ${reportId}:`, refundError),
      );
    }
    console.error("Analysis error:", error);
    res.status(500).json({
      error: friendlyAiError(error, "Failed to analyze report"),
      // Lets the signup flow tell "AI is temporarily out of capacity" apart
      // from "this report/request is invalid" without string-matching the
      // (possibly localized) friendly message shown to the patient.
      transient,
      reportId,
    });
  }
});

// Static, non-personalized fallback used when the AI diet-chart generation
// fails entirely (all providers exhausted, deprecated model, malformed JSON,
// etc). Never invented per-report content — just sensible general dietary
// guidance, clearly labelled via `source: "static_fallback"` in the response
// so the UI can tell the patient this isn't tailored to their findings.
const STATIC_FALLBACK_DIET_CHART = {
  targetedConditions: ["General wellness (personalized plan unavailable right now)"],
  overview:
    "We couldn't generate a plan tailored to your specific findings right now, so here is a general, balanced dietary guide. Please check back later for a personalized plan, or consult your doctor or a dietitian about your specific results.",
  duration: "Ongoing — revisit once a personalized plan can be generated",
  dailyCalories: "Follow your usual balanced intake unless advised otherwise by a doctor",
  waterIntake: "6-8 glasses (about 2-2.5 liters) of water daily, more in hot weather or with physical activity",
  meals: {
    earlyMorning: { time: "6:00-7:00 AM", foods: ["A glass of warm water", "A few soaked almonds or walnuts"], notes: "Helps kickstart digestion" },
    breakfast: { time: "8:00-9:00 AM", foods: ["Whole grains (oats, whole wheat)", "A portion of fruit", "Low-fat dairy or a plant-based alternative"], notes: "Aim for fiber and protein together" },
    midMorning: { time: "11:00-11:30 AM", foods: ["A piece of seasonal fruit or a handful of nuts"], notes: "Keeps energy steady between meals" },
    lunch: { time: "1:00-2:00 PM", foods: ["Whole grains or rice", "A portion of lentils or lean protein", "A generous serving of vegetables", "A small salad"], notes: "Fill half your plate with vegetables" },
    eveningSnack: { time: "4:30-5:30 PM", foods: ["Herbal tea or buttermilk", "Roasted chana or fruit"], notes: "Avoid fried snacks where possible" },
    dinner: { time: "7:00-8:00 PM", foods: ["Light whole-grain meal or soup", "Steamed or sauteed vegetables"], notes: "Try to eat at least 2-3 hours before sleeping" },
  },
  foodBenefits: [
    { food: "Leafy greens", targetedCondition: "General health", scienceBehind: "Rich in fiber, vitamins, and minerals that support overall metabolic health.", timelineToEffect: "Ongoing" },
    { food: "Whole grains", targetedCondition: "General health", scienceBehind: "Provide steady energy and support healthy digestion and blood sugar levels.", timelineToEffect: "Ongoing" },
  ],
  recoveryTimeline: {
    week1: "Focus on building consistent, balanced meal timing and hydration.",
    weeks2to4: "Continue balanced eating; monitor how you feel and consult your doctor about specific findings.",
    months2to3: "Revisit your report findings with a dietitian for a tailored plan if concerns persist.",
    longTerm: "Sustained balanced nutrition supports long-term health regardless of specific findings.",
  },
  avoidFoods: ["Excess fried and processed foods", "Sugary beverages", "Excess salt/sodium"],
  supplements: ["Consult your doctor before starting any supplement, especially given your specific report findings"],
  specialNotes: [
    "This is a general guide, not a substitute for a plan based on your specific report — please try generating your personalized plan again shortly, or consult your doctor or a registered dietitian.",
  ],
};

router.post("/diet-chart", async (req, res) => {
  const { findings, patientName, patientAge, reportType } = req.body;
  if (!findings || !Array.isArray(findings) || findings.length === 0) {
    return res.status(400).json({ error: "No findings provided" });
  }

  // Only generate a therapeutic chart for abnormal findings
  const abnormalFindings = findings.filter((f: any) => f.status === 'warning' || f.status === 'critical');
  if (abnormalFindings.length === 0) {
    return res.json({ allNormal: true });
  }

  try {
    const findingSummary = abnormalFindings.map((f: any) =>
      `• ${f.parameter}: ${f.value} [${f.status.toUpperCase()}] — ${f.explanation}`
    ).join('\n');

    const systemPrompt = `You are a clinical nutritionist and dietitian with 20+ years of experience designing therapeutic diet plans based on medical reports. Create a focused, evidence-based therapeutic diet plan ONLY for the abnormal findings.

Rules:
- ONLY address the abnormal parameters listed. Do NOT include generic healthy-eating advice unless directly relevant.
- For every food recommended, explain the specific biochemical reason it helps that condition.
- Provide a realistic, evidence-based recovery timeline with clear milestones.
- Include specific Indian/South Asian food options with portions.
- Be realistic — if improvement takes 3 months, say so honestly.

Return ONLY valid JSON in this exact format (no extra keys):
{
  "targetedConditions": ["Condition 1 (parameter: value)", "Condition 2 (parameter: value)"],
  "overview": "2-3 sentence focused summary of what dietary changes will address and why",
  "duration": "Specific duration with reasoning (e.g., '12 weeks — time needed for red blood cell regeneration')",
  "dailyCalories": "Caloric target with reasoning",
  "waterIntake": "Daily fluid target with reasoning",
  "meals": {
    "earlyMorning": { "time": "6:00-7:00 AM", "foods": ["Food with portion — why it helps"], "notes": "Specific tip" },
    "breakfast": { "time": "8:00-9:00 AM", "foods": ["Food with portion — why it helps", "Food with portion — why it helps"], "notes": "Specific tip" },
    "midMorning": { "time": "11:00-11:30 AM", "foods": ["Food with portion — why it helps"], "notes": "Specific tip" },
    "lunch": { "time": "1:00-2:00 PM", "foods": ["Food with portion — why it helps", "Food with portion — why it helps", "Food with portion — why it helps"], "notes": "Specific tip" },
    "eveningSnack": { "time": "4:30-5:30 PM", "foods": ["Food with portion — why it helps"], "notes": "Specific tip" },
    "dinner": { "time": "7:00-8:00 PM", "foods": ["Food with portion — why it helps", "Food with portion — why it helps"], "notes": "Specific tip" }
  },
  "foodBenefits": [
    { "food": "Specific food name", "targetedCondition": "Which parameter it addresses", "scienceBehind": "Clear explanation of the biochemical mechanism — how this food fixes the problem", "timelineToEffect": "Realistic estimate of when patient will notice improvement (e.g., '2-3 weeks')" },
    { "food": "Specific food name", "targetedCondition": "Which parameter it addresses", "scienceBehind": "Clear explanation", "timelineToEffect": "Realistic estimate" }
  ],
  "recoveryTimeline": {
    "week1": "What the patient should expect and feel in the first 7 days of following this diet",
    "weeks2to4": "Expected changes and measurable improvements between weeks 2-4",
    "months2to3": "What lab results and symptoms should show at the 2-3 month mark",
    "longTerm": "What sustained dietary adherence achieves in 6+ months — specific to the conditions"
  },
  "avoidFoods": ["Food — specific reason it worsens the condition"],
  "supplements": ["Supplement with dose — specific reason and expected timeline"],
  "specialNotes": ["Specific actionable medical note"]
}`;

    const content = await callClaude(
      "diet_chart",
      systemPrompt,
      `Patient: ${patientName || 'Patient'}, Age: ${patientAge || 'Not specified'}, Report Type: ${reportType || 'Medical Report'}\n\nABNORMAL FINDINGS REQUIRING DIETARY INTERVENTION:\n${findingSummary}\n\nGenerate a targeted therapeutic diet plan addressing ONLY these abnormal findings. Include full food-science explanations and a realistic recovery timeline. Return only valid JSON with no markdown or code blocks.`,
    );
    const dietChart = JSON.parse(content);
    res.json({ ...dietChart, source: "ai_generated" });
  } catch (error) {
    // Layered fallback, same philosophy as /explain-condition and the
    // simulation engine's generateRoundSafe: one failing AI call should
    // never dead-end the patient with a bare 500. Fall back to a static,
    // non-personalized general diet chart rather than fabricating
    // report-specific advice we can't actually generate right now.
    console.error("Diet chart error, falling back to static plan:", error);
    res.json({ ...STATIC_FALLBACK_DIET_CHART, source: "static_fallback" });
  }
});

// llama-3.1-8b-instant is capped at 6000 tokens per minute (prompt + max_tokens
// requested — Groq counts the ceiling, not just actual usage). A single big
// translation call for a report with many findings can request more than that
// on its own and gets rejected with 413 "Request too large", independent of
// any other traffic. Stay safely under the cap and split large payloads into
// several smaller calls instead of raising the tier for a rephrasing task.
const TRANSLATE_TPM_CAP = 6000;
const TRANSLATE_SAFETY_MARGIN = 300;
// Non-Latin scripts (Hindi, Chinese, Arabic, ...) can need far more output
// tokens per source token than a length-based estimate suggests, so keep the
// INPUT chunk small and let the per-call ceiling use whatever TPM budget is
// left — a fixed small output cap silently truncates the JSON and drops
// findings instead of erroring.
const TRANSLATE_INPUT_CHUNK_BUDGET = 1200;
const TRANSLATE_MAX_OUTPUT_CEILING = 4200;

/** Rough token estimate (~4 chars/token for English) — good enough for budgeting, not billing. */
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** Greedily group items so each group's stringified size stays under `budgetTokens`. */
function chunkBySize<T>(items: T[], budgetTokens: number): T[][] {
  const chunks: T[][] = [];
  let current: T[] = [];
  let currentTokens = 0;
  for (const item of items) {
    const itemTokens = estimateTokens(JSON.stringify(item));
    if (current.length > 0 && currentTokens + itemTokens > budgetTokens) {
      chunks.push(current);
      current = [];
      currentTokens = 0;
    }
    current.push(item);
    currentTokens += itemTokens;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

/**
 * Runs the actual translation work (the same layered-fallback logic that used
 * to sit directly inside the request handler) and writes its outcome to the
 * task row + cache. Called fire-and-forget after the 202 response — the
 * caller must never `await` this on the request path.
 */
async function processTranslationTask(
  taskId: string,
  contentHash: string,
  findings: any[],
  keyInsights: string[] | undefined,
  overviewSubtitle: string | undefined,
  targetLanguage: string,
): Promise<void> {
  const task = await getTranslationTask(taskId);
  if (!task || !await consentStillActive(task.processing_consent_id)) return;
  const consent = await pool.query("SELECT user_id,owner_key FROM privacy_consents WHERE id=$1", [task.processing_consent_id]);
  if (!consent.rows[0]) return;
  const c = consent.rows[0];
  const release = await privacyLock(c.user_id ? `privacy:user:${c.user_id}` : `privacy:session:${c.owner_key}`);
  try {
    if (!await consentStillActive(task.processing_consent_id) || !await getTranslationTask(taskId)) return;
    await runTranslationTask(taskId, contentHash, findings, keyInsights, overviewSubtitle, targetLanguage);
  } finally { await release(); }
}

async function runTranslationTask(taskId: string, contentHash: string, findings: any[], keyInsights: string[] | undefined, overviewSubtitle: string | undefined, targetLanguage: string): Promise<void> {
  await markTranslationTaskProcessing(taskId);
  try {
    const uiStrings = {
      analysisOverview: "Analysis Overview",
        keyInsightsTitle: "Key Insights",
        summary: "Summary",
        normal: "Normal",
        needsAttention: "Needs Attention",
        critical: "Critical",
        clickToFilter: "Click to filter",
        clearFilter: "Clear Filter",
        detailedAnalysis: "Detailed Analysis",
        noResults: "No results found for this filter.",
        yourValue: "Your Value",
        normalRange: "Normal Range",
        visualAnalysis: "Visual Analysis",
        precautions: "Precautions to Take",
        dietary: "Dietary Recommendations",
        fullDietChart: "Full Diet Chart",
        risks: "Potential Risks if Untreated",
        futureOutlook: "AI-Powered Future Outlook",
        generatingAnalysis: "Generating personalized analysis...",
        showMore: "Show More",
        showLess: "Show Less",
        whyHappens: "Why does this happen?",
        recommendedConsultation: "Recommended Medical Consultation",
        referredByDoctor: "Your Referring Doctor",
        signOut: "Sign Out",
        patient: "Patient",
        age: "Age",
        lab: "Lab",
        reportDate: "Report Date",
        analysisDate: "Analysis Date",
        referredBy: "Referred By",
        aiAccuracy: "AI Accuracy",
        accuracy: "Accuracy",
        results: "Results",
        backToEnglish: "Back to English",
        reportNowIn: "Report is now displayed in",
        referredByPrefix: "Referred by",
      followUpSpecialists: "Follow up with the specialists below based on your findings.",
      basedOnReport: "Based on your report findings, we recommend the following specialists:",
    };

    const findingPayloads = findings.map((f: any) => ({
      id: f.id,
      explanation: f.explanation || "",
      cause: f.cause || "",
      precautions: f.precautions || [],
      diet: f.diet || [],
      risks: f.risks || [],
      futureAnalysis: f.futureAnalysis || "",
    }));

    const systemPrompt = `You are a professional medical translator. Translate the following medical report content from English into ${targetLanguage}.

Rules:
- Translate ALL string values faithfully and accurately — this includes UI labels, section headings, button text, and medical content
- Keep all JSON keys exactly as they are (do not translate key names)
- Do NOT translate medical parameter names, numeric values, measurement units, or proper nouns (patient names, hospital names, drug names, "HbA1c", etc.)
- Maintain the exact same JSON structure
- Use clear, natural language appropriate for patients
- Preserve the helpful and informative tone throughout

Return ONLY the translated JSON with the exact same structure.`;

    const systemTokens = estimateTokens(systemPrompt);

    // One Groq call per chunk, each sized to stay under the 8B model's TPM cap.
    // The output ceiling uses whatever TPM budget is left after the actual
    // input, rather than a fixed number — a fixed cap silently truncates the
    // JSON (and drops findings) for languages whose script tokenizes heavier
    // than English.
    //
    // The 6000 TPM cap is a single shared bucket for the whole model across
    // ALL concurrent requests (this app's chat/plain_explanation/normal_summary
    // tasks share it too) — so chunks are sent one at a time, never in
    // parallel, and a 429 is retried with backoff rather than failing outright.
    async function translateChunk<T>(payload: T): Promise<T> {
      const userContent = `Translate this to ${targetLanguage}:\n\n${JSON.stringify(payload, null, 2)}`;
      const inputTokens = systemTokens + estimateTokens(userContent);
      const maxTokens = Math.max(
        300,
        Math.min(TRANSLATE_MAX_OUTPUT_CEILING, TRANSLATE_TPM_CAP - inputTokens - TRANSLATE_SAFETY_MARGIN),
      );
      let lastError: unknown;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const content = await callClaude("translation", systemPrompt, userContent, [], true, maxTokens);
          return JSON.parse(content) as T;
        } catch (err: any) {
          lastError = err;
          if (err?.status === 429 && attempt < 2) {
            const retryAfterSec = Number(err?.headers?.["retry-after"]);
            const waitMs = Number.isFinite(retryAfterSec) ? retryAfterSec * 1000 : 1500 * (attempt + 1);
            await new Promise((resolve) => setTimeout(resolve, Math.min(waitMs, 8000)));
            continue;
          }
          throw err;
        }
      }
      throw lastError;
    }

    // Layered fallback, same philosophy as /explain-condition and /diet-chart:
    // a single chunk's AI call failing (quota, transient 5xx, malformed JSON)
    // should degrade only that chunk, never fail the whole report. Each
    // failed chunk falls back to its original English content untouched, and
    // `translationIncomplete` tells the UI to show a note rather than
    // silently mixing translated and English text with no explanation.
    let translationIncomplete = false;
    const metaPayload = {
      overviewSubtitle: overviewSubtitle || "",
      keyInsights: keyInsights || [],
      ui: uiStrings,
    };
    let metaTranslated: typeof metaPayload;
    try {
      metaTranslated = await translateChunk(metaPayload);
    } catch (err) {
      console.error("[translate] meta chunk failed, falling back to original English:", err);
      translationIncomplete = true;
      metaTranslated = metaPayload;
    }

    // Findings can be arbitrarily large (many abnormal parameters, long
    // explanations) — split into small chunks so each request leaves generous
    // headroom for a heavier-than-English translated output.
    const findingChunks = chunkBySize(findingPayloads, TRANSLATE_INPUT_CHUNK_BUDGET);
    const translatedFindings: any[] = [];
    for (const chunk of findingChunks) {
      try {
        const translatedChunk = await translateChunk(chunk);
        translatedFindings.push(...(Array.isArray(translatedChunk) ? translatedChunk : []));
      } catch (err) {
        console.error(
          `[translate] findings chunk failed (${chunk.length} item(s)), falling back to original English:`,
          err,
        );
        translationIncomplete = true;
        translatedFindings.push(...chunk);
      }
    }

    const result = {
      overviewSubtitle: (metaTranslated as any).overviewSubtitle,
      keyInsights: (metaTranslated as any).keyInsights,
      ui: (metaTranslated as any).ui,
      findings: translatedFindings,
      // Present even when false so the client type is stable; the UI only
      // needs to show a note when this is true.
      translationIncomplete,
    };
    await markTranslationTaskComplete(taskId, result);
    // Only cache a fully-succeeded translation — caching a degraded
    // (translationIncomplete) result would serve that same partial fallback
    // to every future viewer even after the provider recovers.
    if (!translationIncomplete) {
      const task = await getTranslationTask(taskId);
      if (task) await setCachedTranslation(contentHash, targetLanguage, result, task.owner_key ?? undefined, task.processing_consent_id ?? undefined);
    }
  } catch (error) {
    // Total failure (bad request shape aside) still shouldn't dead-end the
    // report — fall back to the original, untranslated English content
    // rather than a bare 500, with a note so the UI is honest about it.
    console.error("Translation error, falling back to original English content:", error);
    await markTranslationTaskComplete(taskId, {
      overviewSubtitle: overviewSubtitle || "",
      keyInsights: keyInsights || [],
      ui: undefined,
      findings,
      translationIncomplete: true,
    });
  }
}

router.post("/translate", async (req, res) => {
  const { findings, keyInsights, overviewSubtitle, targetLanguage } = req.body;
  if (!targetLanguage) return res.status(400).json({ error: "targetLanguage is required" });
  if (!findings || !Array.isArray(findings)) return res.status(400).json({ error: "findings array is required" });

  try {
    // Content-addressed cache: an identical (findings + keyInsights +
    // overviewSubtitle + targetLanguage) payload yields an identical
    // translation, so re-viewing or re-opening the same report is free.
    const contentHash = createHash("sha256")
      .update(`${ownerKey(req)}:${res.locals.processingConsent.id}:${targetLanguage}:${JSON.stringify({ findings, keyInsights, overviewSubtitle })}`)
      .digest("hex");

    const cached = await getCachedTranslation(contentHash);
    if (cached) {
      console.log(`[translate] cache=hit (0 tokens)`);
      return res.status(200).json({ ...cached, cached: true });
    }

    // Cache miss: the actual AI call can take 15+ seconds, so this never
    // blocks the request — a task is queued, processed in the background,
    // and the client polls GET /translate/status/:taskId for the result.
    const taskId = await createTranslationTask(contentHash, targetLanguage, ownerKey(req), res.locals.processingConsent.id);
    processTranslationTask(taskId, contentHash, findings, keyInsights, overviewSubtitle, targetLanguage).catch((err) =>
      console.error(`[translate] task ${taskId} failed unexpectedly:`, err),
    );
    res.status(202).json({ status: "pending", taskId });
  } catch (error) {
    console.error("Translation request error:", error);
    res.status(500).json({ error: "Could not start translation." });
  }
});

router.get("/translate/status/:taskId", async (req, res) => {
  try {
    const task = await getTranslationTask(req.params.taskId);
    if (!task || task.owner_key !== ownerKey(req) ||
        !await consentStillActive(task.processing_consent_id) ||
        Date.now() - task.created_at.getTime() > 24 * 60 * 60 * 1000) {
      return res.status(404).json({ error: "Task not found or expired" });
    }

    if (task.status === "complete") {
      return res.json({ status: "complete", ...(task.result as object) });
    }
    if (task.status === "failed") {
      return res.status(500).json({ status: "failed", error: task.error ?? "Translation failed" });
    }
    return res.json({ status: task.status }); // queued | processing
  } catch (error) {
    console.error("Translation status error:", error);
    res.status(500).json({ error: "Could not fetch translation status." });
  }
});

router.get("/users/exists", async (req, res) => {
  try {
    const email = (req.query.email as string || "").trim().toLowerCase();
    if (!email) return res.status(400).json({ error: "email query param is required" });
    const exists = !!(await findUserByEmail(email)) || (await emailExists(email));
    res.json({ exists });
  } catch (error) {
    console.error("users/exists error:", error);
    res.status(500).json({ error: "Failed to check email" });
  }
});

/**
 * Pricing rule (see also the comment on POST /analyze): every produced
 * report costs one extra_report credit, and this must be enforced here —
 * where the report is actually persisted — never by trusting an earlier
 * request's session state, because a client can call this endpoint
 * directly and skip the earlier one.
 *
 * If `clientReportId` matches an existing spend transaction for this exact
 * user and action (i.e. POST /api/analyze already charged for this
 * analysis and handed back this id), that charge is honored and reused as
 * the report's id — no second charge. Otherwise a fresh charge is made
 * right now. Either way the caller gets back an id that is guaranteed to
 * have exactly one paid-for extra_report charge behind it.
 */
export async function verifyOrChargeExtraReport(
  userId: number,
  clientReportId: string | undefined,
): Promise<{ ok: true; reportId: string } | { ok: false; balance: number }> {
  if (clientReportId) {
    // A prior spend for this exact reportId can be reused ONLY if it was
    // never refunded. A refund is issued when that analysis permanently
    // failed (see server/queue/analysisQueue.ts) or when a later save/queue
    // step for it errored (see the catch blocks below and in
    // POST /reports/queue-pending) — in both cases the credit has already
    // been returned to the wallet, so treating the original spend as still
    // "paid" here would let a client resubmit the same reportId with
    // arbitrary analysis data and get a report for free. Fetch every
    // transaction for this reference_id and only honor the spend if no
    // matching refund exists.
    const existingTransactions = await db
      .select({ id: creditTransactions.id, kind: creditTransactions.kind })
      .from(creditTransactions)
      .where(
        and(
          eq(creditTransactions.reference_id, clientReportId),
          eq(creditTransactions.user_id, userId),
          eq(creditTransactions.action_type, "extra_report"),
        ),
      );
    const hasUnrefundedSpend =
      existingTransactions.some((t) => t.kind === "spend") && !existingTransactions.some((t) => t.kind === "refund");
    if (hasUnrefundedSpend) {
      return { ok: true, reportId: clientReportId };
    }
  }
  const reportId = crypto.randomUUID();
  const spend = await spendCredits(userId, ACTION_COST.extra_report, "extra_report", reportId);
  if (!spend.ok) {
    return { ok: false, balance: spend.balance };
  }
  return { ok: true, reportId };
}

router.post("/reports", async (req, res) => {
  try {
    const { fileName, fileType, fileUrl, analysisData, userData, reportId: clientReportId } = req.body;
    let userId = req.session.userId;
    let accountEmail = userData?.email ? normaliseEmail(userData.email) : req.session.email;

    if (userData?.email) {
      const emailLower = normaliseEmail(userData.email);
      // Only enforce uniqueness for brand-new signups. A patient who is
      // already signed in as this email (e.g. uploading a follow-up report
      // from the dashboard) must be allowed to add another report.
      const alreadySignedInAsThisUser = req.session.userId && req.session.email === emailLower;
      if (alreadySignedInAsThisUser) {
        userId = req.session.userId;
      } else {
        if (!userData.password || String(userData.password).length < 6) {
          return res.status(400).json({ error: "A password of at least 6 characters is required to create your account." });
        }
        const createdUser = await createUser(emailLower, userData.password);
        if (!createdUser) {
          return res.status(409).json({ error: "EMAIL_EXISTS" });
        }
        userId = createdUser.id;
        accountEmail = createdUser.email;
        req.session.userId = createdUser.id;
        req.session.email = createdUser.email;
        await ensureWallet(createdUser.id);
      }
    }

    // Identity Guard: figure out which family profile this report belongs to
    // before it's ever written, so it's never visible under the wrong
    // person's history even for a moment.
    let profileResolution: { profileId: number | null; identityReview: Record<string, unknown> | null } = { profileId: null, identityReview: null };
    if (userId) {
      profileResolution = await resolveProfileForNewReport(userId, analysisData.patientName, analysisData.patientAge, analysisData.patientSex);
    }

    let reportId = crypto.randomUUID();
    let charged = false;
    if (userId) {
      const priced = await verifyOrChargeExtraReport(userId, typeof clientReportId === "string" ? clientReportId : undefined);
      if (!priced.ok) {
        return res.status(402).json({
          error: "You're out of free reports. Add credits to analyze another report.",
          actionType: "extra_report",
          required: ACTION_COST.extra_report,
          balance: priced.balance,
        });
      }
      reportId = priced.reportId;
      charged = true;
    }

    let report;
    try {
      await bindPrivacyAccount(req);
      report = await saveHealthReport({
        id: reportId,
        report_type: analysisData.reportType,
        file_name: fileName,
        file_type: fileType,
        file_url: fileUrl,
        patient_name: analysisData.patientName,
        patient_age: analysisData.patientAge,
        profile_id: profileResolution.profileId,
        identity_review: profileResolution.identityReview,
        analysis_data: analysisData,
        report_date: normalizeReportDate(analysisData.reportDate),
        lab_provider: analysisData.labProvider,
        referred_by_doctor: analysisData.referredByDoctor,
        ai_accuracy_percentage: analysisData.aiAccuracy,
        key_insights: analysisData.keyInsights,
        first_name: userData?.firstName,
        last_name: userData?.lastName,
        email: accountEmail,
        user_id: userId || null,
        preferred_language: userData?.language || "English",
        // Credentials live only on users; this legacy report column remains
        // untouched for a safe phased migration.
        password_hash: null,
        terms_accepted_at: new Date(),
        processing_consent_id: res.locals.processingConsent.id,
      });
    } catch (error) {
      // The credit was already spent above; if the report row itself never
      // made it into the database, the patient must not be left having paid
      // for a report that doesn't exist. Refund before surfacing the
      // failure. (Once saveHealthReport has succeeded, the report exists
      // and is usable, so a later failure — e.g. saving findings — must not
      // refund a credit that already bought something real.)
      if (charged) {
        await creditWallet(userId!, ACTION_COST.extra_report, "refund", reportId, db, "extra_report").catch((refundError) =>
          console.error(`[reports] failed to refund extra_report credit for ${reportId}:`, refundError),
        );
      }
      throw error;
    }

    if (analysisData.findings && analysisData.findings.length > 0) {
      await saveReportFindings(analysisData.findings, report.id);
    }

    res.json({
      success: true,
      reportId: report.id,
      identityReview: profileResolution.identityReview,
    });
  } catch (error) {
    console.error("Save report error:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to save report" });
  }
});

/**
 * Used only when /api/analyze failed with a transient (capacity/timeout)
 * error. Creates the account + report exactly like /api/reports does, but
 * without a finished analysis: the report is saved as "queued" with the raw
 * extracted text, analysis runs in the background (kicked off here and
 * retried by the sweep cron if the process restarts), and the client polls
 * /api/reports/:id/status. This is what keeps a full AI-provider outage from
 * ever blocking account creation or losing an uploaded report.
 */
router.post("/reports/queue-pending", async (req, res) => {
  try {
    const { fileName, fileType, fileUrl, extractedText, isImageBased, userData, reportId: clientReportId } = req.body;
    if (!extractedText?.trim()) {
      return res.status(400).json({ error: "No text content provided" });
    }
    let userId = req.session.userId;
    let accountEmail = userData?.email ? normaliseEmail(userData.email) : req.session.email;

    if (userData?.email) {
      const emailLower = normaliseEmail(userData.email);
      const alreadySignedInAsThisUser = req.session.userId && req.session.email === emailLower;
      if (alreadySignedInAsThisUser) {
        userId = req.session.userId;
      } else {
        if (!userData.password || String(userData.password).length < 6) {
          return res.status(400).json({ error: "A password of at least 6 characters is required to create your account." });
        }
        const createdUser = await createUser(emailLower, userData.password);
        if (!createdUser) {
          return res.status(409).json({ error: "EMAIL_EXISTS" });
        }
        userId = createdUser.id;
        accountEmail = createdUser.email;
        req.session.userId = createdUser.id;
        req.session.email = createdUser.email;
        await ensureWallet(createdUser.id);
      }
    }

    // Same pricing rule as POST /reports (see verifyOrChargeExtraReport
    // above): honor a matching charge already made by POST /api/analyze for
    // this exact analysis (identified by `clientReportId`), or charge here
    // directly. If this report's analysis later fails permanently (see
    // server/queue/analysisQueue.ts), that charge is refunded there.
    let reportId = crypto.randomUUID();
    let charged = false;
    if (userId) {
      const priced = await verifyOrChargeExtraReport(userId, typeof clientReportId === "string" ? clientReportId : undefined);
      if (!priced.ok) {
        return res.status(402).json({
          error: "You're out of free reports. Add credits to analyze another report.",
          actionType: "extra_report",
          required: ACTION_COST.extra_report,
          balance: priced.balance,
        });
      }
      reportId = priced.reportId;
      charged = true;
    }

    let report;
    try {
      await bindPrivacyAccount(req);
      report = await saveHealthReport({
        id: reportId,
        report_type: fileType === "pdf" ? "PDF Report" : "Medical Report",
        file_name: fileName,
        file_type: fileType,
        file_url: fileUrl,
        analysis_data: null,
        first_name: userData?.firstName,
        last_name: userData?.lastName,
        email: accountEmail,
        user_id: userId || null,
        preferred_language: userData?.language || "English",
        password_hash: null,
        terms_accepted_at: new Date(),
        processing_consent_id: res.locals.processingConsent.id,
        analysis_status: "queued",
        analysis_raw_text: extractedText,
        analysis_is_image_based: !!isImageBased,
      });
    } catch (error) {
      // Same reasoning as POST /reports: don't leave the patient having paid
      // for a report that never made it into the queue.
      if (charged) {
        await creditWallet(userId!, ACTION_COST.extra_report, "refund", reportId, db, "extra_report").catch((refundError) =>
          console.error(`[reports/queue-pending] failed to refund extra_report credit for ${reportId}:`, refundError),
        );
      }
      throw error;
    }

    res.json({ success: true, reportId: report.id, analysisStatus: "queued" });

    // Fire-and-forget: try immediately so a healthy provider serves this
    // within seconds rather than waiting for the next sweep tick. If the
    // process restarts before this finishes, the sweep cron picks it back up.
    processReportAnalysis(report.id).catch((err) =>
      console.error(`[reports/queue-pending] background analysis failed for ${report.id}:`, err),
    );
  } catch (error) {
    console.error("Queue pending report error:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to save report" });
  }
});

/** Polling endpoint for a queued/processing report. Never returns the raw
 * provider error — only calm, patient-facing status copy. */
router.get("/reports/:id/status", requireAuth, async (req, res) => {
  try {
    const report = await getHealthReportById(req.params.id);
    if (!report) return res.status(404).json({ error: "Report not found" });
    if (report.email?.toLowerCase() !== req.session.email) {
      return res.status(403).json({ error: "Access denied" });
    }
    if (report.analysis_status === "complete") {
      // Same redaction as every other report-read endpoint — this is the
      // poller a fresh (queued/background-analyzed) report resolves through,
      // so it must never hand back cause/diet/risks before insights_unlocked.
      const { analysis_data: redactedAnalysisData } = redactReportInsights(report);
      return res.json({
        status: "complete",
        analysisData: redactedAnalysisData,
        reportId: report.id,
        identityReview: report.identity_review ?? null,
      });
    }
    if (report.analysis_status === "failed") {
      return res.json({
        status: "failed",
        message: "We weren't able to finish analyzing this report automatically. Our team has been notified — please try uploading it again in a little while.",
      });
    }
    return res.json({
      status: report.analysis_status, // "queued" | "processing"
      message: "We're still preparing your explanation. This can take a few minutes during periods of high demand.",
    });
  } catch (error) {
    console.error("Report status error:", error);
    res.status(500).json({ error: "Failed to check report status" });
  }
});

router.post("/auth/signin", async (req, res) => {
  // Per-IP throttle (keyed on req.ip set by Express via trust-proxy, not raw headers)
  const ip = req.ip || "unknown";
  if (!checkSigninRateLimit(ip, signinIpRateMap)) {
    return res.status(429).json({ error: "Too many sign-in attempts. Please wait 15 minutes before trying again." });
  }
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }
    // Per-account throttle (not bypassable by IP rotation or header spoofing)
    const emailKey = normaliseEmail(email);
    if (!checkSigninRateLimit(emailKey, signinEmailRateMap)) {
      return res.status(429).json({ error: "Too many sign-in attempts. Please wait 15 minutes before trying again." });
    }
    const user = await verifyPassword(emailKey, password);
    if (!user) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    const reports = await getHealthReportsByEmail(user.email);
    await recordRetentionActivity(user.id, true);
    // Regenerate the session ID at the privilege boundary so a pre-login
    // session identifier can never be fixed onto an authenticated session.
    await new Promise<void>((resolve, reject) =>
      req.session.regenerate(err => (err ? reject(err) : resolve()))
    );
    req.session.email = emailKey;
    req.session.userId = user.id;
    // A user may have legacy or incomplete report records. Login must return a
    // report the results screen can actually render rather than signalling
    // success and leaving the client to fall back to the public landing page.
    const latestWithAnalysis = reports.find(report =>
      report.analysis_data &&
      typeof report.analysis_data === "object" &&
      Array.isArray((report.analysis_data as any).findings)
    );
    if (!latestWithAnalysis) {
      return res.status(409).json({
        error: "We found your account, but there is no completed report available to open yet."
      });
    }
    const { password_hash: _ph, ...safeLatest } = latestWithAnalysis;
    // Pay-per-use credits: this was sending the raw, unredacted report —
    // cause/diet/risks for a report that was never unlocked would leak on
    // every sign-in instead of only after paying. Route it through the same
    // redaction every other report-read endpoint uses.
    const redactedLatest = redactReportInsights(safeLatest);
    res.json({
      report: redactedLatest,
      analysis_data: redactedLatest.analysis_data,
      first_name: latestWithAnalysis.first_name,
      last_name: latestWithAnalysis.last_name,
      email: user.email,
    });
  } catch (error) {
    console.error("Sign-in error:", error);
    res.status(500).json({ error: "Sign in failed. Please try again." });
  }
});

router.post("/auth/signout", (req, res) => {
  req.session.destroy((err) => {
    if (err) console.error("Session destroy error:", err);
    res.json({ success: true });
  });
});

router.get("/reports", requireAuth, async (req, res) => {
  try {
    const sessionEmail = req.session.email!;
    const userId = req.session.userId!;
    // Identity Guard: only the active family profile's reports are visible,
    // so history/trend views can never silently mix two different people.
    // A legacy account without profiles needs explicit profile setup; never
    // create health-derived records as a side effect of a read or fall back
    // to a cross-person query. Its unassigned reports remain accessible via
    // the dedicated unassigned-reports route and the private account export.
    const activeProfileId = await getActiveProfileId(req);
    const reports = activeProfileId
      ? await getHealthReportsByEmailAndProfile(sessionEmail, activeProfileId)
      : [];
    // Annotate each report with its simulation status so a report picker can
    // show "not yet simulated / in progress / complete" before the user
    // opens one — purely a label join, no new AI calls or simulation writes.
    const runs = await getSimulationRunsByUserId(userId);
    const runByReportId = new Map(runs.map(r => [r.report_id, r]));
    res.json(reports.map(({ password_hash: _ph, ...r }) => {
      const run = runByReportId.get(r.id);
      const simulationStatus: "not_started" | "in_progress" | "complete" = !run
        ? "not_started"
        : run.report_data
        ? "complete"
        : "in_progress";
      return redactReportInsights({ ...r, simulationStatus, simulationCurrentStage: run?.current_stage ?? null });
    }));
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch reports" });
  }
});

router.get("/reports/:id", requireAuth, async (req, res) => {
  try {
    const report = await getHealthReportById(req.params.id);
    if (!report) return res.status(404).json({ error: "Report not found" });
    if (report.email?.toLowerCase() !== req.session.email) {
      return res.status(403).json({ error: "Access denied" });
    }
    const { password_hash: _ph, ...safeReport } = report;
    res.json(redactReportInsights(safeReport));
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch report" });
  }
});

router.delete("/reports/:id", requireAuth, async (req, res) => {
  try {
    const report = await getHealthReportById(req.params.id);
    if (!report) return res.status(404).json({ error: "Report not found" });
    if (report.email?.toLowerCase() !== req.session.email) {
      return res.status(403).json({ error: "Access denied" });
    }
    const release = await privacyLock(lockKey(req));
    try { await eraseOwnedData(req.session.userId!, String(req.params.id)); }
    finally { await release(); }
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: "Failed to delete report" });
  }
});

// ── Patient profiles (family members under one account) ───────────────────────

/** Reports whose (decrypted) patient_name doesn't match a profile's
 * normalized_name closely enough — surfaced as a "these look like different
 * people, sort them out?" nudge per profile. Cheap in-memory comparison over
 * an account's own (typically small) report list; no new AI/DB cost. */
function findMixedNameWarnings(reports: Awaited<ReturnType<typeof getHealthReportsByEmail>>, profile: { id: number; normalized_name: string }): boolean {
  const distinctNames = new Set(
    reports
      .filter((r) => r.profile_id === profile.id && r.patient_name)
      .map((r) => normalizeName(r.patient_name))
      .filter((n) => n && n !== profile.normalized_name),
  );
  return distinctNames.size > 0;
}

router.get("/profiles", requireAuth, async (req, res) => {
  try {
    const userId = req.session.userId!;
    const profiles = await getProfilesByUserId(userId);
    const activeProfileId = await getActiveProfileId(req);
    const allReports = await getHealthReportsByEmail(req.session.email!);
    const unassignedCount = allReports.filter((r) => !r.profile_id).length;
    res.json({
      activeProfileId,
      unassignedCount,
      profiles: profiles.map((p) => ({
        id: p.id,
        displayName: p.display_name,
        relationship: p.relationship,
        approxAge: p.approx_age,
        sex: p.sex ?? null,
        isPrimary: p.is_primary,
        isActive: p.id === activeProfileId,
        // Only surface the nudge if it hasn't already been dismissed for
        // this profile, so it's a one-time prompt, not a recurring nag.
        hasMixedNames: !p.mixed_warning_dismissed && findMixedNameWarnings(allReports, p),
      })),
    });
  } catch (error) {
    console.error("Get profiles error:", error);
    res.status(500).json({ error: "Failed to fetch profiles" });
  }
});

/** Add a family member profile. Also usable to resolve a mismatch dialog:
 * pass `attachReportId` to move that pending report onto the new profile in
 * the same call. No profile-count limit — that is a future billing concern. */
router.post("/profiles", requireAuth, async (req, res) => {
  try {
    const userId = req.session.userId!;
    const { displayName, relationship, approxAge, sex, attachReportId } = req.body;
    if ((relationship === "child" || (typeof approxAge === "number" && approxAge < 18)) && !GUARDIAN_VERIFICATION_READY) {
      return res.status(409).json({ error: "Child profile collection is paused until an independent guardian-verification procedure is approved. Do not submit a child's name or reports yet." });
    }
    if (!displayName || typeof displayName !== "string" || !displayName.trim()) {
      return res.status(400).json({ error: "A name is required." });
    }
    if (sex !== undefined && sex !== null && sex !== "male" && sex !== "female") {
      return res.status(400).json({ error: "sex must be \"male\", \"female\", or null" });
    }
    const normalizedSex = sex === "male" || sex === "female" ? sex : null;
    const created = await createPatientProfile({
      user_id: userId,
      display_name: displayName.trim(),
      normalized_name: normalizeName(displayName),
      approx_age: typeof approxAge === "number" ? approxAge : null,
      sex: normalizedSex,
      relationship: typeof relationship === "string" && relationship.trim() ? relationship.trim() : "family member",
      is_primary: false,
    });

    if (attachReportId) {
      const report = await getHealthReportById(attachReportId);
      if (report && report.email?.toLowerCase() === req.session.email) {
        await assignReportToProfile(attachReportId, created.id);
      }
    }

    res.json({
      id: created.id,
      displayName: created.display_name,
      relationship: created.relationship,
      approxAge: created.approx_age,
      isPrimary: created.is_primary,
    });
  } catch (error) {
    console.error("Create profile error:", error);
    res.status(500).json({ error: "Failed to create profile" });
  }
});

/** Switch which family profile the patient is currently viewing/uploading as. */
router.patch("/profiles/active", requireAuth, async (req, res) => {
  try {
    const userId = req.session.userId!;
    const { profileId } = req.body;
    const owned = await getOwnedProfile(Number(profileId), userId);
    if (!owned) return res.status(404).json({ error: "Profile not found" });
    req.session.activeProfileId = owned.id;
    res.json({ success: true, activeProfileId: owned.id });
  } catch (error) {
    console.error("Switch active profile error:", error);
    res.status(500).json({ error: "Failed to switch profile" });
  }
});

/** Update editable fields on an existing profile. Currently supports sex only.
 * Pass sex: null to clear an auto-learned value. */
router.patch("/profiles/:id", requireAuth, async (req, res) => {
  try {
    const userId = req.session.userId!;
    const owned = await getOwnedProfile(Number(req.params.id), userId);
    if (!owned) return res.status(404).json({ error: "Profile not found" });

    const { sex, displayName, relationship, approxAge } = req.body;

    // Build a validated patch — only include fields that were actually sent.
    const patch: Parameters<typeof updatePatientProfile>[1] = {};

    if ("sex" in req.body) {
      if (sex !== null && sex !== "male" && sex !== "female") {
        return res.status(400).json({ error: "sex must be \"male\", \"female\", or null" });
      }
      patch.sex = sex;
    }
    if ("displayName" in req.body) {
      if (typeof displayName !== "string" || !displayName.trim()) {
        return res.status(400).json({ error: "displayName must be a non-empty string" });
      }
      patch.displayName = displayName.trim();
    }
    if ("relationship" in req.body) {
      if (typeof relationship !== "string" || !relationship.trim()) {
        return res.status(400).json({ error: "relationship must be a non-empty string" });
      }
      patch.relationship = relationship.trim();
    }
    if ("approxAge" in req.body) {
      if (approxAge !== null && approxAge !== undefined) {
        const age = Number(approxAge);
        if (!Number.isInteger(age) || age < 0 || age > 150) {
          return res.status(400).json({ error: "approxAge must be an integer between 0 and 150" });
        }
        patch.approxAge = age;
      } else {
        patch.approxAge = null;
      }
    }

    await updatePatientProfile(owned.id, patch);

    res.json({ success: true });
  } catch (error) {
    console.error("Update profile error:", error);
    res.status(500).json({ error: "Failed to update profile" });
  }
});

router.post("/profiles/:id/dismiss-mixed-warning", requireAuth, async (req, res) => {
  try {
    const userId = req.session.userId!;
    const owned = await getOwnedProfile(Number(req.params.id), userId);
    if (!owned) return res.status(404).json({ error: "Profile not found" });
    await dismissMixedWarning(owned.id);
    res.json({ success: true });
  } catch (error) {
    console.error("Dismiss mixed warning error:", error);
    res.status(500).json({ error: "Failed to dismiss warning" });
  }
});

/** Reports still pending an identity decision — either flagged
 * different_person at upload time, or predating this feature and never
 * confidently backfilled into a profile. Drives the one-time "sort them
 * out" prompt for existing accounts with mixed history. */
router.get("/profiles/unassigned-reports", requireAuth, async (req, res) => {
  try {
    const userId = req.session.userId!;
    const reports = await getUnassignedReportsByUserId(userId);
    res.json(
      reports.map((r) => ({
        id: r.id,
        patientName: r.patient_name,
        patientAge: r.patient_age,
        reportType: r.report_type,
        createdAt: r.created_at,
        identityReview: r.identity_review,
      })),
    );
  } catch (error) {
    console.error("Get unassigned reports error:", error);
    res.status(500).json({ error: "Failed to fetch unassigned reports" });
  }
});

/** Resolves a pending identity decision for one report — "this is still me"
 * (attach to an existing profile) or "this is someone else" (attach to a
 * newly created profile, via POST /profiles?attachReportId instead). */
router.patch("/reports/:id/profile", requireAuth, async (req, res) => {
  try {
    const { profileId } = req.body;
    const report = await getHealthReportById(req.params.id);
    if (!report) return res.status(404).json({ error: "Report not found" });
    if (report.email?.toLowerCase() !== req.session.email) {
      return res.status(403).json({ error: "Access denied" });
    }
    const owned = await getOwnedProfile(Number(profileId), req.session.userId!);
    if (!owned) return res.status(404).json({ error: "Profile not found" });
    const updated = await assignReportToProfile(report.id, owned.id);
    res.json({ success: true, report: updated });
  } catch (error) {
    console.error("Assign report to profile error:", error);
    res.status(500).json({ error: "Failed to update report" });
  }
});

// ── Disease Simulation Framework persistence ──────────────────────────────────
// Ownership is always re-derived from the authenticated session
// (req.session.userId) and the report's own user_id — a caller can never read
// or write another user's simulation progress just by guessing a reportId.

async function loadOwnedReportOrRespond(req: express.Request, res: express.Response) {
  const report = await getHealthReportById(req.params.reportId);
  if (!report) {
    res.status(404).json({ error: "Report not found" });
    return null;
  }
  if (report.email?.toLowerCase() !== req.session.email || report.user_id !== req.session.userId) {
    res.status(403).json({ error: "Access denied" });
    return null;
  }
  return report;
}

router.get("/reports/:reportId/simulation-state", requireAuth, async (req, res) => {
  try {
    const report = await loadOwnedReportOrRespond(req, res);
    if (!report) return;
    const run = await getSimulationRunForOwner(req.params.reportId, req.session.userId!);
    res.json(run ?? null);
  } catch (error) {
    console.error("Failed to fetch simulation state:", error);
    res.status(500).json({ error: "Failed to fetch simulation state" });
  }
});

const SIMULATION_PATCH_FIELDS = [
  "current_stage",
  "max_stage_reached",
  "ontology_data",
  "graph_data",
  "simulation_data",
  "simulation_in_progress",
  "report_data",
  "interrogate_history",
  "grounding_level",
] as const;

router.patch("/reports/:reportId/simulation-state", requireAuth, async (req, res) => {
  try {
    const report = await loadOwnedReportOrRespond(req, res);
    if (!report) return;

    const body = req.body ?? {};
    const patch: SimulationRunPatch = {};
    for (const field of SIMULATION_PATCH_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(body, field)) {
        (patch as any)[field] = body[field];
      }
    }

    const run = await upsertSimulationRun(req.params.reportId, req.session.userId!, patch);
    res.json(run);
  } catch (error) {
    console.error("Failed to save simulation state:", error);
    res.status(500).json({ error: "Failed to save simulation state" });
  }
});

router.post("/appointments", requireAuth, async (req, res) => {
  try {
    const body = { ...req.body, patient_email: req.session.email!, id: crypto.randomUUID() };
    const parsed = insertAppointmentSchema.safeParse(body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid appointment data", details: parsed.error.issues });
    }
    const appointment = await createAppointment(parsed.data);
    res.json(appointment);
  } catch (error) {
    console.error("Appointment error:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to book appointment" });
  }
});

router.get("/appointments", requireAuth, async (req, res) => {
  try {
    const appointments = await getAppointments(req.session.email!);
    res.json(appointments);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch appointments" });
  }
});

/**
 * Best-effort anatomical guess used only by the fallback layers below (layers
 * 2 and 3 of /explain-condition), which have no AI available to infer
 * location from context. Matches organ/region keywords against text we
 * already have, so an obviously localizable finding (e.g. "Left anterior
 * 1/3 true vocal cord" or "Kidney stone") still highlights the right region
 * instead of falling through to the generic "general" bucket. Returns null —
 * never a guess — when nothing matches OR the text names more than one
 * distinct organ/region, so the caller can honestly fall back to "general"
 * rather than pick an arbitrary winner.
 *
 * Two safety rules keep this from turning into medical misinformation:
 *  1. Every alternative uses explicit word/stem boundaries (\b) so a short
 *     medical stem can never match as a substring of an unrelated word —
 *     e.g. "uter" would otherwise match "outer" (as in "cortical bone...
 *     outer shell"), and a bare "valve" would wrongly fire on the
 *     (intestinal) ileocecal valve.
 *  2. Matches are grouped into "families" (e.g. left_kidney/right_kidney/
 *     generic kidney are all the "kidney" family) and a family only
 *     contributes ONE match, preferring a sided term over the unsided one
 *     within the same family. If the text matches MORE THAN ONE distinct
 *     family (e.g. a glossary definition mentioning "an enzyme found in
 *     liver, heart, and muscle cells"), that's treated as ambiguous and
 *     discarded — never resolved by array order, which would arbitrarily
 *     favor whichever organ happens to be listed first.
 */
const ANATOMY_KEYWORDS: Array<{ pattern: RegExp; highlight: string; where: string; family: string }> = [
  { pattern: /\bvocal\s+cord(s)?\b|\blarynx\b|\blaryng\w*|\bpharynx\b|\bpharyng\w*|\btonsil(s)?\b|\bthroat\b|\btrachea\b|\bvoice\s+box\b/i, highlight: "throat", where: "your throat and voice box, in your neck", family: "throat" },
  { pattern: /\bheart\b|\bcardiac\b|\bcoronary\b|\bmyocard\w*/i, highlight: "heart", where: "your heart, in the center of your chest", family: "heart" },
  { pattern: /\bbrain\b|\bcerebral\b|\bcranial\b|\bskull\b/i, highlight: "brain", where: "your brain, inside your skull", family: "brain" },
  { pattern: /\bdiaphragm\b/i, highlight: "diaphragm", where: "your diaphragm, the muscle just below your lungs", family: "diaphragm" },
  { pattern: /\bliver\b|\bhepat\w*/i, highlight: "liver", where: "your liver, in the upper right part of your abdomen", family: "liver" },
  { pattern: /\bgall\s?bladder\b|\bbiliary\b/i, highlight: "gallbladder", where: "your gallbladder, just beneath your liver", family: "gallbladder" },
  { pattern: /\bpancrea\w*/i, highlight: "pancreas", where: "your pancreas, behind your stomach", family: "pancreas" },
  { pattern: /\bstomach\b|\bgastric\b/i, highlight: "stomach", where: "your stomach, in the upper abdomen", family: "stomach" },
  { pattern: /\bspleen\b|\bsplen\w*/i, highlight: "spleen", where: "your spleen, in the upper left part of your abdomen", family: "spleen" },
  { pattern: /\besophag\w*|\boesophag\w*/i, highlight: "esophagus", where: "your esophagus, the tube connecting your throat to your stomach", family: "esophagus" },
  // Negative lookbehind excludes "gallbladder" AND the spaced "gall bladder"
  // — both are already caught by the gallbladder pattern above and must
  // never also match here (guessAnatomy treats 2+ distinct families as
  // ambiguous and discards the guess entirely).
  { pattern: /\b(?<!gall\s)(?:urinary\s+)?bladder\b|\bvesical\b|\bcystitis\b/i, highlight: "bladder", where: "your bladder, in the pelvis", family: "bladder" },
  { pattern: /\badrenal\w*/i, highlight: "adrenal_glands", where: "your adrenal glands, sitting on top of each kidney", family: "adrenal_glands" },
  { pattern: /\bsmall\s+intestine\b|\bduoden\w*|\bjejun\w*|\bileum\b/i, highlight: "small_intestine", where: "your small intestine", family: "small_intestine" },
  { pattern: /\blarge\s+intestine\b|\bcolon\b|\bcolonic\b|\brectal\b|\brectum\b|\bcolorectal\b/i, highlight: "large_intestine", where: "your large intestine (colon)", family: "large_intestine" },
  { pattern: /\bspine\b|\bspinal\b|\bvertebra\w*|\bdisc\b/i, highlight: "spine", where: "your spine", family: "spine" },
  // "cervical" is deliberately excluded — it's ambiguous with the cervical
  // spine/lymph nodes in the neck, and the unambiguous "cervix" already
  // covers the gynecological sense.
  { pattern: /\buterus\b|\buterine\b|\bovary\b|\bovaries\b|\bovarian\b|\bcervix\b|\bendometri\w*/i, highlight: "uterus", where: "your uterus, in the pelvis", family: "uterus" },
  { pattern: /\bprostate\b/i, highlight: "prostate", where: "your prostate, below the bladder", family: "prostate" },
];

/**
 * Kidneys and lungs are paired organs, so "left"/"right" needs its own
 * resolution instead of the generic first-match-wins loop below: if the
 * text names ONE side, report that side; if it names BOTH sides (or neither
 * side but the organ generically), report the unsided "kidney"/"lung"
 * highlight rather than silently picking whichever side's pattern happens
 * to be checked first.
 */
function matchPairedOrgan(
  text: string,
  leftPattern: RegExp,
  rightPattern: RegExp,
  genericPattern: RegExp,
  leftHighlight: string,
  rightHighlight: string,
  genericHighlight: string,
  whereLeft: string,
  whereRight: string,
  whereGeneric: string,
): { highlight: string; where: string } | null {
  const left = leftPattern.test(text);
  const right = rightPattern.test(text);
  if (left && right) return { highlight: genericHighlight, where: whereGeneric };
  if (left) return { highlight: leftHighlight, where: whereLeft };
  if (right) return { highlight: rightHighlight, where: whereRight };
  if (genericPattern.test(text)) return { highlight: genericHighlight, where: whereGeneric };
  return null;
}

function guessAnatomy(text: string): { highlight: string; whereInBody: string } | null {
  const families = new Map<string, { highlight: string; where: string }>();

  const kidney = matchPairedOrgan(
    text,
    /\bleft\s+kidney\b/i,
    /\bright\s+kidney\b/i,
    /\bkidney(s)?\b|\brenal\b|\bnephro\w*/i,
    "left_kidney",
    "right_kidney",
    "kidney",
    "your left kidney, in the upper back part of your abdomen",
    "your right kidney, in the upper back part of your abdomen",
    "one of your kidneys, in the upper back part of your abdomen",
  );
  if (kidney) families.set("kidney", kidney);

  const lung = matchPairedOrgan(
    text,
    /\bleft\s+lung\b/i,
    /\bright\s+lung\b/i,
    /\blung(s)?\b|\bpulmonary\b|\bbronch\w*/i,
    "left_lung",
    "right_lung",
    "lung",
    "your left lung, on the left side of your chest",
    "your right lung, on the right side of your chest",
    "your lungs, in your chest",
  );
  if (lung) families.set("lung", lung);

  for (const { pattern, highlight, where, family } of ANATOMY_KEYWORDS) {
    if (families.has(family)) continue;
    if (pattern.test(text)) families.set(family, { highlight, where });
  }

  if (families.size !== 1) return null; // no match, or more than one distinct region — don't guess
  const only = [...families.values()][0];
  return { highlight: only.highlight, whereInBody: `This finding relates to ${only.where}.` };
}

/**
 * Layered fallback so one failing AI call never dead-ends this modal — same
 * philosophy as the simulation engine's generateRoundSafe. Each layer is
 * only reached if every layer above it failed or had nothing to offer:
 *   1. AI-generated plain-language explanation (the normal path)
 *   2. Static glossary entry for this term, if one exists — human-written,
 *      no AI involved, always available
 *   3. Honest fallback — the technical wording the client already has,
 *      never an invented explanation
 * `source` travels with the response so the UI can label anything short of
 * layer 1 instead of presenting it as if the AI had generated it.
 */
router.post("/explain-condition", requireAuth, async (req, res) => {
  const { parameterName, value, explanation, reportId } = req.body;
  if (!parameterName) return res.status(400).json({ error: "parameterName is required" });

  // Same Premium Insights lock as cause/diet/risks (server/credits/reportLock.ts)
  // — the client already redacts this via `finding.locked`, but the paid AI
  // call itself must also refuse to run for a report that isn't unlocked, or
  // a caller could bypass the UI lock by hitting this endpoint directly.
  //
  // The paywall half of that check is gated on CREDITS_ENABLED exactly like
  // redactFinding(). While credits are switched off nothing may be paywalled,
  // regardless of a report's stored `insights_unlocked` flag — otherwise this
  // endpoint 402s on every report the client believes is unlocked, and the
  // modal falls back to the raw report wording with no explanation of why.
  // The ownership check is NOT part of that: it stays on unconditionally.
  if (reportId) {
    const report = await getHealthReportById(reportId);
    if (!report) return res.status(404).json({ error: "Report not found" });
    if (report.email?.toLowerCase() !== req.session.email) {
      return res.status(403).json({ error: "Access denied" });
    }
    if (CREDITS_ENABLED && !report.insights_unlocked) {
      return res.status(402).json({ error: "Condition explainer is part of Premium Insights", locked: true });
    }
  }

  try {
    const raw = await callClaude(
      "plain_explanation",
      `You are a medical educator explaining conditions to patients in simple, friendly language.
Return ONLY valid JSON with no markdown or code blocks, using this exact structure:
{
  "simpleExplanation": "2-3 sentences explaining what this condition/finding is in simple non-technical language a patient can understand",
  "whereInBody": "one sentence describing exactly where in the body this occurs (e.g. 'This happens at the junction of your stomach and the diaphragm, the dome-shaped muscle below your lungs')",
  "whatHappens": "one sentence describing the mechanism (e.g. 'A portion of the stomach pushes upward through the opening in the diaphragm')",
  "highlight": "ONE of these exact strings that best represents the affected organ/region: brain, heart, left_lung, right_lung, diaphragm, stomach, liver, gallbladder, pancreas, spleen, left_kidney, right_kidney, adrenal_glands, bladder, small_intestine, large_intestine, esophagus, spine, blood, skin, throat, uterus, prostate, general. Use 'blood' for hematological findings (anemia, clotting, white cell counts) that circulate throughout the bloodstream rather than sitting in one organ. Use 'skin' for dermatological findings (rashes, lesions, skin biopsies) that aren't localized to one internal organ. Use 'adrenal_glands' for cortisol/aldosterone/adrenaline findings even though there are two glands — they're never described per side. Only use 'general' when the finding truly has no anatomical location (e.g. a calculated ratio or a systemic score) — prefer 'blood' or 'skin' whenever they apply.",
  "severity_note": "one short reassuring sentence about what this finding means for the patient"
}`,
      `Medical finding: "${parameterName}" — Value: "${value || 'abnormal'}"${explanation ? `\nContext: ${explanation}` : ''}\n\nExplain this to a patient.`,
    );
    const data = JSON.parse(raw);
    return res.json({ ...data, source: "ai_generated" });
  } catch (err: any) {
    // Log the ACTUAL error server-side — a bare 500 tells us nothing about
    // whether this was a dead model, an exhausted quota, or a bad prompt.
    console.error("[explain-condition] AI layer failed, falling back:", {
      parameterName,
      message: err?.message,
      code: err?.code,
      status: err?.status,
    });
  }

  // Layer 2 — static glossary, matched case-insensitively against the term.
  const glossaryEntry = GLOSSARY.find(
    (g) => g.term.toLowerCase() === String(parameterName).toLowerCase(),
  );
  if (glossaryEntry) {
    // Deliberately matched against the parameter NAME only, not the glossary
    // definition text: a definition explains general medical background
    // (e.g. "CRP... produced by the liver", "AST... found in liver, heart,
    // and muscle cells") which describes physiology, not where THIS finding
    // is located — matching against it turned diffuse blood markers into
    // false organ-specific claims.
    const anatomy = guessAnatomy(String(parameterName));
    return res.json({
      simpleExplanation: glossaryEntry.definition,
      whereInBody: anatomy?.whereInBody || "",
      whatHappens: "",
      highlight: anatomy?.highlight || "general",
      severity_note: explanation || "Ask your doctor if you'd like this explained in more detail.",
      source: "glossary",
    });
  }

  // Layer 3 — honest failure: show the technical wording we already have
  // rather than a dead end. Never fabricate a plain-language explanation.
  // Here `explanation` is this report's own finding-specific wording (not a
  // generic glossary definition), so it's safe to include in the match.
  const anatomy = guessAnatomy(`${parameterName || ""} ${explanation || ""}`);
  return res.json({
    simpleExplanation: explanation || `"${parameterName}" is a finding from your report.`,
    whereInBody: anatomy?.whereInBody || "",
    whatHappens: "",
    highlight: anatomy?.highlight || "general",
    severity_note: "We couldn't generate a simpler explanation right now — this is the original wording from your report.",
    source: "unavailable",
  });
});

// ── Visual Overview — "Ask about my report" voice/text Q&A ───────────────────
//
// Grounds the answer strictly in the findings the client sends (the same
// translated/unlocked findings already visible on the page) — never in the
// model's own medical knowledge beyond explaining what's already there. No
// stored conversation: each question is answered independently, matching how
// the mic control on the client resets after every question.
// Minimal per-user sliding-window limiter for /ask-report: this endpoint
// calls an external LLM on arbitrary user text, so an authenticated user
// spamming it is a real AI-cost abuse vector, not just noise. 20 requests
// per 10 minutes is generous for a "read your report aloud and ask
// follow-ups" flow while bounding worst-case cost per account.
const ASK_REPORT_RATE_LIMIT = 20;
const ASK_REPORT_RATE_WINDOW_MS = 10 * 60 * 1000;
const askReportRequestLog = new Map<number, number[]>();

function isAskReportRateLimited(userId: number): boolean {
  const now = Date.now();
  const windowStart = now - ASK_REPORT_RATE_WINDOW_MS;
  const recent = (askReportRequestLog.get(userId) ?? []).filter((t) => t > windowStart);
  if (recent.length >= ASK_REPORT_RATE_LIMIT) {
    askReportRequestLog.set(userId, recent);
    return true;
  }
  recent.push(now);
  askReportRequestLog.set(userId, recent);
  return false;
}

router.post("/ask-report", requireAuth, async (req, res) => {
  const userId = req.session.userId!;
  if (isAskReportRateLimited(userId)) {
    return res.status(429).json({ error: "Too many questions in a short time. Please wait a bit and try again." });
  }

  const { question, findings, language } = req.body;
  if (!question?.trim()) return res.status(400).json({ error: "question is required" });
  if (typeof question !== "string" || question.length > 2000) {
    return res.status(400).json({ error: "question is too long" });
  }
  if (!Array.isArray(findings) || findings.length === 0) {
    return res.status(400).json({ error: "findings is required" });
  }
  if (findings.length > 100) {
    return res.status(400).json({ error: "too many findings" });
  }

  const findingsBlock = findings
    .map((f: any, i: number) =>
      `${i + 1}. ${f.parameter}: ${f.value ?? "n/a"} (normal range: ${f.normalRange ?? "n/a"}) — status: ${f.status ?? "unknown"}\n   Explanation: ${f.explanation ?? ""}`,
    )
    .join("\n");

  // The report itself (and this control's voice) is already in the
  // patient's chosen language — the answer must match, or a patient reading
  // a Hindi report would hear/see an English reply to their question.
  const targetLanguage = typeof language === "string" && language.trim() ? language.trim() : "English";
  const languageInstruction =
    targetLanguage.toLowerCase() !== "english"
      ? `\n\nRespond ONLY in ${targetLanguage}, matching the language of the report itself. Do not answer in English.`
      : "";

  const systemPrompt = `You are a medical assistant helping a patient understand their own lab report. You must answer ONLY using the findings listed below — never invent a value, a finding, or a diagnosis that isn't in this list. If the patient asks about something not covered by these findings, say plainly that it isn't in this report and suggest they ask their doctor. Keep answers short (2-4 sentences), warm, and free of unexplained jargon. Never state a diagnosis — describe what the report shows and what it can mean, and recommend a doctor for anything requiring medical judgement.${languageInstruction}

REPORT FINDINGS:
${findingsBlock}`;

  try {
    const response = await callClaude("chat", systemPrompt, question.trim(), [], false);
    res.json({ response, source: "ai_generated" });
  } catch (error) {
    console.error("Ask-report error, falling back to honest message:", error);
    res.json({
      response: "I couldn't answer that right now — please try asking again in a moment.",
      source: "unavailable",
    });
  }
});

router.patch("/appointments/:id/status", requireAuth, async (req, res) => {
  try {
    const existing = await getAppointmentById(req.params.id);
    if (!existing) return res.status(404).json({ error: "Appointment not found" });
    if (existing.patient_email?.toLowerCase() !== req.session.email) {
      return res.status(403).json({ error: "Access denied" });
    }
    const { status } = req.body;
    const appointment = await updateAppointmentStatus(req.params.id, status);
    if (!appointment) return res.status(404).json({ error: "Appointment not found" });
    res.json(appointment);
  } catch (error) {
    res.status(500).json({ error: "Failed to update appointment" });
  }
});

router.post("/auth/forgot-password", async (req, res) => {
  try {
    const { email } = req.body;
    if (!email?.trim()) {
      return res.status(400).json({ error: "Email is required" });
    }
    const normalised = normaliseEmail(email);

    // Allow recovery both for migrated accounts and for legacy accounts whose
    // reports never carried a usable credential (they get a users row when the
    // reset completes).
    const user = await findUserByEmail(normalised);
    const hasLegacyReports = user ? false : await emailExists(normalised);
    if (user || hasLegacyReports) {
      const tokenRow = await createPasswordResetToken(normalised);
      const appBaseUrl = process.env.APP_BASE_URL
        || (process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : null)
        || "http://localhost:5000";
      const resetUrl = `${appBaseUrl}/reset-password?token=${tokenRow.token}`;
      await sendPasswordResetEmail(normalised, resetUrl);
    }

    res.json({ success: true });
  } catch (error) {
    console.error("forgot-password error:", error);
    res.json({ success: true });
  }
});

router.post("/auth/reset-password", async (req, res) => {
  try {
    const { token, password } = req.body;
    if (!token || !password) {
      return res.status(400).json({ error: "Token and password are required" });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters" });
    }

    const existing = await getPasswordResetToken(token);
    if (!existing) {
      return res.status(400).json({ error: "INVALID_TOKEN" });
    }
    if (existing.used) {
      return res.status(400).json({ error: "TOKEN_USED" });
    }
    if (new Date() > new Date(existing.expires_at)) {
      return res.status(400).json({ error: "TOKEN_EXPIRED" });
    }
    // Atomic claim — a concurrent submission of the same token loses here.
    const tokenRow = await consumePasswordResetToken(token);
    if (!tokenRow) {
      return res.status(400).json({ error: "TOKEN_USED" });
    }

    let user = await findUserByEmail(tokenRow.email);
    if (user) {
      await setUserPassword(user.id, password);
    } else {
      // Legacy account that predates the users table and never had a stored
      // credential — the reset creates its authoritative account row now.
      user = await createUser(tokenRow.email, password);
      if (!user) return res.status(400).json({ error: "INVALID_TOKEN" });
    }
    await linkReportsToUser(tokenRow.email, user.id);

    res.json({ success: true });
  } catch (error) {
    console.error("reset-password error:", error);
    res.status(500).json({ error: "Failed to reset password. Please try again." });
  }
});

// ── Diet Progress persistence ────────────────────────────────────────────────

router.get("/diet-progress", requireAuth, async (req, res) => {
  try {
    const email = req.session.email!;
    const record = await getDietProgress(email);
    // "No progress saved yet" is a normal state for a patient who has never
    // ticked a milestone, not an error. Returning 404 made every first visit
    // log a red GET …404 in the browser console. Answer 200 with a null body;
    // the client already treats a null record as "fall back to localStorage".
    res.json(record ?? null);
  } catch (error) {
    console.error("GET diet-progress error:", error);
    res.status(500).json({ error: "Failed to fetch diet progress" });
  }
});

router.post("/diet-progress", requireAuth, async (req, res) => {
  try {
    const { startDate, milestones, clientUpdatedAt } = req.body;
    const email = req.session.email!;
    if (!startDate || !milestones || typeof milestones !== "object") {
      return res.status(400).json({ error: "startDate and milestones are required" });
    }
    const record = await saveDietProgress(
      email,
      startDate,
      milestones,
      typeof clientUpdatedAt === "string" ? clientUpdatedAt : null
    );
    if (record === null) {
      // Stale write — return the current server record so the client can reconcile
      const current = await getDietProgress(email);
      return res.status(409).json(current);
    }
    res.json(record);
  } catch (error) {
    console.error("POST diet-progress error:", error);
    res.status(500).json({ error: "Failed to save diet progress" });
  }
});

// ── Diet Charts persistence ─────────────────────────────────────────────────

router.post("/diet-charts", requireAuth, async (req, res) => {
  try {
    const { reportId, chartData, patientName } = req.body;
    if (!reportId || !chartData || typeof chartData !== "object") {
      return res.status(400).json({ error: "reportId and chartData are required" });
    }
    // Verify the report being linked belongs to the authenticated user
    const report = await getHealthReportById(reportId);
    if (report && report.email?.toLowerCase() !== req.session.email) {
      return res.status(403).json({ error: "Access denied" });
    }
    // Always use the authenticated session email as the chart owner
    const saved = await saveDietChart(reportId, chartData, patientName, req.session.email!);
    res.json(saved);
  } catch (error) {
    console.error("save diet-chart error:", error);
    res.status(500).json({ error: "Failed to save diet chart" });
  }
});

// Must be defined before /:reportId to avoid Express treating "email-reminders" as a reportId
router.get("/diet-charts/email-reminders", requireAuth, async (req, res) => {
  try {
    const email = req.session.email!;
    const emailRemindersEnabled = await getDietChartEmailRemindersByEmail(email);
    res.json({ email_reminders_enabled: emailRemindersEnabled });
  } catch (error) {
    console.error("get diet-charts/email-reminders error:", error);
    res.status(500).json({ error: "Failed to fetch email reminder preference" });
  }
});

router.get("/diet-charts/:reportId", requireAuth, async (req, res) => {
  try {
    const chart = await getDietChartByReportId(req.params.reportId);
    if (!chart) return res.status(404).json({ error: "No diet chart found for this report" });
    if (chart.patient_email?.toLowerCase() !== req.session.email) {
      return res.status(403).json({ error: "Access denied" });
    }
    res.json(chart);
  } catch (error) {
    console.error("get diet-chart error:", error);
    res.status(500).json({ error: "Failed to fetch diet chart" });
  }
});

// ── Email reminder opt-out for diet chart weekly emails ──────────────────────
router.patch("/diet-charts/email-reminders", requireAuth, async (req, res) => {
  try {
    const { enabled } = req.body;
    const email = req.session.email!;
    if (typeof enabled !== "boolean") {
      return res.status(400).json({ error: "enabled (boolean) is required" });
    }
    const updated = await updateDietChartEmailRemindersByEmail(email, enabled);
    await pool.query("UPDATE users SET reminder_opted_in_at=$1 WHERE id=$2", [enabled ? new Date() : null, req.session.userId]);
    res.json({ updated, email_reminders_enabled: enabled });
  } catch (error) {
    console.error("patch diet-charts/email-reminders error:", error);
    res.status(500).json({ error: "Failed to update email reminder preference" });
  }
});

// ── Simple in-memory rate limiter for sign-in attempts (brute-force protection)
// Two independent throttles: per-IP and per-account-email.
// Per-IP catches distributed spray attacks; per-email blocks targeted account attacks
// regardless of IP rotation or proxy header manipulation.
const signinIpRateMap = new Map<string, { count: number; resetAt: number }>();
const signinEmailRateMap = new Map<string, { count: number; resetAt: number }>();
const SIGNIN_MAX = 10;
const SIGNIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

function checkSigninRateLimit(key: string, map: Map<string, { count: number; resetAt: number }>): boolean {
  const now = Date.now();
  const entry = map.get(key);
  if (!entry || now > entry.resetAt) {
    map.set(key, { count: 1, resetAt: now + SIGNIN_WINDOW_MS });
    return true;
  }
  if (entry.count >= SIGNIN_MAX) return false;
  entry.count += 1;
  return true;
}

// ── Simple in-memory rate limiter for diet-chart email sends ─────────────────
const dietEmailRateMap = new Map<string, { count: number; resetAt: number }>();
const DIET_EMAIL_MAX = 5;
const DIET_EMAIL_WINDOW_MS = 60 * 60 * 1000; // 1 hour

function checkDietEmailRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = dietEmailRateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    dietEmailRateMap.set(ip, { count: 1, resetAt: now + DIET_EMAIL_WINDOW_MS });
    return true;
  }
  if (entry.count >= DIET_EMAIL_MAX) return false;
  entry.count += 1;
  return true;
}

/** Escape a value for safe interpolation into an HTML context. */
function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

/**
 * The shared font stacks quote multi-word families ("Segoe UI"), which would
 * close a `style="…"` attribute early and drop every rule after it. Inline
 * styles are the only styling an email client reliably keeps, so the stacks
 * are re-quoted here rather than restated.
 */
const EMAIL_FONT = {
  display: PRINT_FONT.display.replace(/"/g, "'"),
  body: PRINT_FONT.body.replace(/"/g, "'"),
  mono: PRINT_FONT.mono.replace(/"/g, "'"),
} as const;

function buildDietChartHtml(chartData: any, patientName: string, reportType?: string): string {
  const patientLabel = escapeHtml(patientName || "Patient");
  const MEAL_CONFIG: Array<{ key: string; label: string; icon: string }> = [
    { key: "earlyMorning", label: "Early Morning", icon: "🌅" },
    { key: "breakfast", label: "Breakfast", icon: "🍳" },
    { key: "midMorning", label: "Mid-Morning Snack", icon: "🍎" },
    { key: "lunch", label: "Lunch", icon: "🥗" },
    { key: "eveningSnack", label: "Evening Snack", icon: "☕" },
    { key: "dinner", label: "Dinner", icon: "🌙" },
  ];
  const TIMELINE_STEPS = [
    { key: "week1", label: "Week 1", icon: "🌱" },
    { key: "weeks2to4", label: "Weeks 2–4", icon: "📈" },
    { key: "months2to3", label: "Months 2–3", icon: "🔬" },
    { key: "longTerm", label: "6+ Months", icon: "🏆" },
  ];

  // Email clients strip <style> blocks and <link>ed webfonts, so this copy
  // carries every rule inline and lets each font stack fall back to whatever
  // the reader has. Same tokens, same look — just no stylesheet to lean on.
  const H2 = `font-family:${EMAIL_FONT.display};font-size:16px;font-weight:700;margin:20px 0 10px;color:${PRINT_COLOR.ink};padding-bottom:6px;border-bottom:2px solid ${PRINT_COLOR.border};`;
  const CARD = `margin-bottom:14px;padding:14px 16px;border-radius:10px;background:${PRINT_COLOR.bg};border:1px solid ${PRINT_COLOR.border};`;
  const heading2 = (text: string, color?: string) =>
    `<h2 style="${H2}${color ? `color:${color};` : ""}">${text}</h2>`;

  const mealRows = MEAL_CONFIG.map(({ key, label, icon }) => {
    const meal = chartData.meals?.[key];
    if (!meal) return "";
    const foods: string[] = meal.foods || [];
    return `
      <div style="${CARD}">
        <div style="font-family:${EMAIL_FONT.display};font-weight:700;color:${PRINT_COLOR.ink};margin-bottom:6px;">${icon} ${label} <span style="font-family:${EMAIL_FONT.mono};font-weight:400;color:${PRINT_COLOR.muted};font-size:12px;">${escapeHtml(meal.time || "")}</span></div>
        ${foods.map((f: string) => `<div style="padding:2px 0;color:${PRINT_COLOR.ink};font-size:13px;">• ${escapeHtml(f)}</div>`).join("")}
        ${meal.notes ? `<div style="margin-top:6px;font-size:11px;color:${PRINT_COLOR.muted};font-style:italic;">💡 ${escapeHtml(meal.notes)}</div>` : ""}
      </div>`;
  }).join("");

  // These badges name the findings the plan is treating — a clinical verdict,
  // so Alert Red is the correct hue here (and the only place it appears).
  const conditionBadges = (chartData.targetedConditions || []).map((c: string) =>
    `<span style="display:inline-block;background:${PRINT_COLOR.urgentDeep};color:${PRINT_COLOR.surface};padding:3px 10px;border-radius:20px;font-size:12px;font-weight:600;margin:2px;">${escapeHtml(c)}</span>`
  ).join("");

  const foodBenefitRows = (chartData.foodBenefits || []).map((fb: any) => `
    <div style="margin-bottom:12px;padding:14px;border-radius:10px;background:${PRINT_COLOR.bg};border:1px solid ${PRINT_COLOR.border};border-left:4px solid ${PRINT_COLOR.primary};">
      <div style="font-family:${EMAIL_FONT.display};font-weight:700;color:${PRINT_COLOR.primaryDeep};font-size:14px;">🍃 ${escapeHtml(fb.food)}</div>
      <div style="font-size:12px;color:${PRINT_COLOR.muted};margin:2px 0 6px;">Addresses: <strong>${escapeHtml(fb.targetedCondition)}</strong></div>
      <div style="font-size:13px;color:${PRINT_COLOR.ink};line-height:1.6;">${escapeHtml(fb.scienceBehind)}</div>
      <div style="margin-top:6px;font-size:12px;color:${PRINT_COLOR.primaryDeep};font-weight:600;">⏱ Expected improvement: <span style="font-family:${EMAIL_FONT.mono};">${escapeHtml(fb.timelineToEffect)}</span></div>
    </div>`
  ).join("");

  const timelineRows = TIMELINE_STEPS.map(step => {
    const text = chartData.recoveryTimeline?.[step.key] || "";
    if (!text) return "";
    return `
      <div style="margin-bottom:10px;padding:12px 14px;border-radius:10px;background:${PRINT_COLOR.bg};border-left:4px solid ${PRINT_COLOR.teal};">
        <div style="font-family:${EMAIL_FONT.display};font-weight:700;font-size:13px;color:${PRINT_COLOR.tealDeep};margin-bottom:4px;">${step.icon} ${step.label}</div>
        <div style="font-size:13px;color:${PRINT_COLOR.muted};line-height:1.6;">${escapeHtml(text)}</div>
      </div>`;
  }).join("");

  const avoidFoodsHtml = (chartData.avoidFoods || []).length
    ? `${heading2("⚠️ Foods to Strictly Avoid", PRINT_COLOR.urgentDeep)}<ul style="margin:0 0 8px;padding-left:20px;">${(chartData.avoidFoods as string[]).map(f => `<li style="padding:2px 0;font-size:13px;color:${PRINT_COLOR.urgentDeep};">${escapeHtml(f)}</li>`).join("")}</ul>`
    : "";
  const supplementsHtml = (chartData.supplements || []).length
    ? `${heading2("💊 Recommended Supplements", PRINT_COLOR.violet)}<ul style="margin:0 0 8px;padding-left:20px;">${(chartData.supplements as string[]).map(s => `<li style="padding:2px 0;font-size:13px;color:${PRINT_COLOR.ink};">${escapeHtml(s)}</li>`).join("")}</ul>`
    : "";
  const notesHtml = (chartData.specialNotes || []).length
    ? `${heading2("★ Important Notes", PRINT_COLOR.monitorDeep)}<ul style="margin:0 0 8px;padding-left:20px;">${(chartData.specialNotes as string[]).map(n => `<li style="padding:2px 0;font-size:13px;color:${PRINT_COLOR.ink};">${escapeHtml(n)}</li>`).join("")}</ul>`
    : "";

  // Daily targets are numbers to follow, not a verdict on a result — cobalt,
  // never Emerald. A table, not a grid: email clients have no CSS grid.
  const metricCell = (value: unknown, label: string) => `
      <td width="33%" valign="top" style="padding:0 6px;">
        <div style="text-align:center;padding:14px;background:${PRINT_COLOR.bg};border-radius:10px;border:1px solid ${PRINT_COLOR.border};border-top:3px solid ${PRINT_COLOR.primary};">
          <div style="font-family:${EMAIL_FONT.mono};font-size:14px;font-weight:700;color:${PRINT_COLOR.primaryDeep};line-height:1.4;">${escapeHtml(value || "")}</div>
          <div style="font-size:11px;color:${PRINT_COLOR.muted};margin-top:3px;">${label}</div>
        </div>
      </td>`;

  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1.0"/>
<title>Therapeutic Diet Chart – ${patientLabel}</title></head>
<body style="margin:0;padding:0;background:${PRINT_COLOR.bg};font-family:${EMAIL_FONT.body};color:${PRINT_COLOR.ink};">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PRINT_COLOR.bg};padding:24px 0;">
<tr><td align="center">
<table width="820" cellpadding="0" cellspacing="0" border="0" style="max-width:820px;background:${PRINT_COLOR.surface};border-radius:14px;">
<tr><td style="padding:32px;font-family:${EMAIL_FONT.body};color:${PRINT_COLOR.ink};">

<div style="padding:20px 24px;background:${PRINT_COLOR.navy};border-radius:14px;margin-bottom:24px;border-bottom:4px solid ${PRINT_COLOR.primary};">
  <div style="font-family:${EMAIL_FONT.mono};font-size:10px;letter-spacing:0.08em;text-transform:uppercase;color:${PRINT_COLOR.slate};margin-bottom:6px;">Kritrima Buddhimattā — Targeted Therapeutic Diet Plan</div>
  <h1 style="font-family:${EMAIL_FONT.display};font-size:24px;font-weight:700;margin:0 0 4px;color:${PRINT_COLOR.surface};">Recovery Diet Chart</h1>
  <div style="color:${PRINT_COLOR.border};font-size:13px;">For ${patientLabel}${reportType ? ` · ${escapeHtml(reportType)}` : ""}</div>
</div>

${heading2("⚠️ Parameters Requiring Dietary Intervention")}
<div style="margin-bottom:16px;">${conditionBadges}</div>

<p style="color:${PRINT_COLOR.muted};font-size:14px;line-height:1.75;margin-bottom:20px;">${escapeHtml(chartData.overview || "")}</p>

<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:18px;">
  <tr>${metricCell(chartData.dailyCalories, "Daily Calories")}${metricCell(chartData.duration, "Plan Duration")}${metricCell(chartData.waterIntake, "Daily Water")}</tr>
</table>

${heading2("🍽️ Daily Meal Plan")}${mealRows}

${foodBenefitRows ? `${heading2("🔬 Why These Foods Work")}${foodBenefitRows}` : ""}

${timelineRows ? `${heading2("📅 Your Recovery Timeline")}${timelineRows}` : ""}

${avoidFoodsHtml}${supplementsHtml}${notesHtml}

<div style="margin-top:28px;padding-top:14px;border-top:1px solid ${PRINT_COLOR.border};font-size:11px;color:${PRINT_COLOR.muted};text-align:center;">Generated by Kritrima Buddhimattā · AI-Powered Medical Analysis · Made in India<br/>
<em>Disclaimer: This therapeutic diet chart is AI-generated and for guidance only. Consult your doctor or certified dietitian before making dietary changes.</em></div>

</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
}

router.post("/diet-chart/email", requireAuth, async (req, res) => {
  try {
    const ip = (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket.remoteAddress || "unknown";
    if (!checkDietEmailRateLimit(ip)) {
      return res.status(429).json({ error: "Too many email requests. Please try again later." });
    }

    const { reportId } = req.body;
    if (!reportId) {
      return res.status(400).json({ error: "reportId is required" });
    }

    // Fetch stored diet chart and its associated report
    const [chart, report] = await Promise.all([
      getDietChartByReportId(reportId),
      getHealthReportById(reportId),
    ]);

    if (!chart) {
      return res.status(404).json({ error: "Diet chart not found. Please generate and save the chart first." });
    }

    // Enforce ownership: chart must belong to the authenticated user
    if (chart.patient_email?.toLowerCase() !== req.session.email &&
        report?.email?.toLowerCase() !== req.session.email) {
      return res.status(403).json({ error: "Access denied" });
    }

    const email = req.session.email!;
    const chartData: any = chart.chart_data;
    const patientName = chart.patient_name || report?.patient_name || "Patient";
    const reportType = (report as any)?.report_type || "";
    const htmlContent = buildDietChartHtml(chartData, patientName, reportType);

    const result = await sendDietChartEmail(email, patientName, htmlContent);
    if (!result.success) {
      return res.status(500).json({ error: result.error || "Failed to send email" });
    }
    res.json({ success: true });
  } catch (error) {
    console.error("diet-chart/email error:", error);
    res.status(500).json({ error: "Failed to send diet chart email" });
  }
});

router.post("/followup-reminder", requireAuth, async (req, res) => {
  try {
    const { patientName, followUpItems, doctorName, reportDate } = req.body;
    const email = req.session.email!;
    if (!patientName || !Array.isArray(followUpItems) || followUpItems.length === 0) {
      return res.status(400).json({ error: "patientName and followUpItems are required" });
    }
    const result = await sendFollowUpReminderEmail(
      email,
      patientName,
      followUpItems,
      doctorName || "",
      reportDate || new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
    );
    if (!result.success) {
      console.error("Follow-up reminder failed:", result.error);
      return res.status(500).json({
        error: result.error || "Failed to send reminder",
      });
    }
    res.json({ success: true });
  } catch (error) {
    console.error("followup-reminder error:", error);
    res.status(500).json({ error: "Failed to send reminder" });
  }
});

// ── Weekly Diet Check-in Email ─────────────────────────────────────────────

router.post("/weekly-checkin", requireAuth, async (req, res) => {
  try {
    const { patientName, completedCount, totalMilestones, nextMilestone, startDate, daysSinceStart, completedMilestones } = req.body;
    const email = req.session.email!;
    if (!patientName) {
      return res.status(400).json({ error: "patientName is required" });
    }
    const result = await sendWeeklyCheckinEmail(email, patientName, {
      completedCount: completedCount ?? 0,
      totalMilestones: totalMilestones ?? 4,
      nextMilestone: nextMilestone ?? null,
      startDate: startDate ?? new Date().toISOString().slice(0, 10),
      daysSinceStart: daysSinceStart ?? 0,
      completedMilestones: completedMilestones ?? [],
    });
    if (!result.success) {
      console.error("Weekly check-in email failed:", result.error);
      const isUnconfigured = result.error === "Email service not configured";
      // 503 Service Unavailable: the email service is not configured, which is
      // an environment/deployment condition rather than a server bug.
      return res.status(isUnconfigured ? 503 : 500).json({
        error: result.error || "Failed to send email",
        ...(isUnconfigured && { code: "EMAIL_SERVICE_UNAVAILABLE" }),
      });
    }
    res.json({ success: true });
  } catch (error) {
    console.error("weekly-checkin error:", error);
    res.status(500).json({ error: "Failed to send check-in email" });
  }
});

// ── Disease Simulation — Graph Construction ────────────────────────────────

router.post("/simulate/graph", async (req, res) => {
  const { entities } = req.body;
  if (!entities || typeof entities !== "object") {
    return res.status(400).json({ error: "No entities provided" });
  }

  try {
    const allEntities: Array<{ name: string; category: string; subcategory?: string; role: string }> = [];
    for (const cat of ["cell_types", "molecular_actors", "environmental_factors", "motives", "factual_anchors"]) {
      const arr = entities[cat] || [];
      for (const e of arr) {
        allEntities.push({ name: e.name, category: cat, subcategory: e.subcategory, role: e.role });
      }
    }

    const entityList = allEntities.map(e => `${e.name} (${e.category})`).join(", ");
    const entityCount = allEntities.length;

    const raw = await callClaude(
      "graph",
      `You are a biomedical network biologist. Given a list of biological entities extracted from a clinical report, generate all biologically plausible relationships between them based on standard medical and molecular biology literature.

For each relationship return an edge object with:
- source: entity name (must exactly match an entity from the input list)
- target: entity name (must exactly match an entity from the input list)  
- type: one of "activates" | "inhibits" | "proximity" | "mutates_into" | "signals"
- strength: 0.0–1.0 (how strong/important this relationship is)
- description: one concise sentence explaining the biological relationship

Type definitions:
- activates: one entity stimulates, upregulates, or promotes another
- inhibits: one entity suppresses, downregulates, or blocks another
- proximity: two entities co-occur in the same biological location/compartment
- mutates_into: a cell or molecule transforms into another form
- signals: a molecule sends a signal to a cell or receptor

Also return:
- nodes: array of { id (entity name), category, subcategory, role, importance (1-10) }
- communities: array of groups of related node ids with a community label
- graph_summary: 2 sentence summary of the key disease mechanisms shown in this graph

Generate all meaningful relationships. Minimum 8 edges, maximum 40 edges. Focus on the most clinically significant relationships.

Return ONLY valid JSON with no markdown or code blocks.`,
      `Generate a biological relationship graph for these ${entityCount} entities:\n${entityList}\n\nContext from disease_focus: ${entities.disease_focus || "unknown"}`
    );
    const result = JSON.parse(raw);
    if (!Array.isArray(result.nodes)) result.nodes = [];
    if (!Array.isArray(result.edges)) result.edges = [];
    if (!Array.isArray(result.communities)) result.communities = [];
    res.json(result);
  } catch (error) {
    console.error("Simulate graph error:", error);
    res.status(500).json({ error: friendlyAiError(error, "Graph construction failed") });
  }
});

// ── Disease Simulation — Ontology Extraction ────────────────────────────────

router.post("/simulate/ontology", async (req, res) => {
  const { reportText, diseaseFilter } = req.body;
  if (!reportText?.trim()) {
    return res.status(400).json({ error: "No report text provided" });
  }

  try {
    const focusHint = diseaseFilter && diseaseFilter !== "auto"
      ? `The user has indicated the disease focus may be: ${diseaseFilter}.`
      : "Auto-detect the primary disease or condition.";

    const raw = await callClaude(
      "ontology",
      `You are a biomedical ontology extractor and disease simulation AI. Given a clinical or pathology report, extract structured biological entities in JSON. The user message states the disease focus.

Extract entities into these five categories:
1. cell_types — cancer cells, immune cells, blood cells, stem cells, fibroblasts, etc.
2. molecular_actors — genes, proteins, biomarkers, enzymes, hormones, antibodies, cytokines, receptors, mutations
3. environmental_factors — hypoxia, acidosis, inflammation, oxidative stress, pH imbalance, nutrient deprivation
4. motives — biological drives each entity exhibits: proliferate, evade immunity, migrate, differentiate, apoptose, repair, suppress, signal, defend
5. factual_anchors — specific numeric values, percentages, scores, grades, staging information directly from the report

For each entity return:
- name: clear entity name
- category: one of the five categories above
- role: one sentence describing its function in the disease context
- confidence: 0.0–1.0 (how confident you are this entity is relevant)
- source_quote: the exact phrase or number from the report that led to this extraction
- subcategory: for cell_types use "healthy" | "diseased" | "immune" | "mutating"; for molecular_actors use "gene" | "protein" | "biomarker" | "cytokine" | "hormone" | "mutation"; leave empty for others

Also return:
- disease_focus: the primary disease or condition identified (short phrase, max 5 words)
- severity_score: integer 0–10 indicating overall severity
- biological_summary: 2–3 sentence plain-language narrative of the biological story in this report

Return ONLY valid JSON matching this exact structure with no additional keys and no markdown or code blocks.`,
      `${focusHint}\n\nExtract biological ontology from this report:\n\n${reportText.slice(0, 8000)}`,
    );
    const result = JSON.parse(raw);

    // Ensure all required arrays are present
    for (const key of ["cell_types", "molecular_actors", "environmental_factors", "motives", "factual_anchors"]) {
      if (!Array.isArray(result[key])) result[key] = [];
    }

    res.json(result);
  } catch (error) {
    console.error("Simulate ontology error:", error);
    res.status(500).json({ error: friendlyAiError(error, "Extraction failed") });
  }
});

// ── Disease Simulation — Round Execution ─────────────────────────────────────

router.post("/simulate/rounds", async (req, res) => {
  const { disease_focus, graph_summary, node_count, edge_count, entity_count, has_diagnosis_summary, channels, round_start, batch_size = 3, current_population } = req.body;
  if (!disease_focus) return res.status(400).json({ error: "disease_focus required" });

  // Simulation is allowed at any grounding tier — an empty graph no longer
  // blocks the run (see shared/stageValidation.ts / GRAPH-CONSTRUCTION-EMPTY-FIX
  // amendment). What matters is that the tier actually used is reported back
  // honestly so the client can label the run instead of presenting it as a
  // normal fully-graphed simulation. Resolution mirrors resolveGroundingLevel
  // on the client: graph (nodes>0) > entities_only (ontology entities>0) >
  // diagnosis_summary (a high-level finding but no granular entities) >
  // findings_only (neither — running off the report's raw findings text).
  const groundingLevel: "graph" | "entities_only" | "diagnosis_summary" | "findings_only" =
    Number(node_count ?? 0) > 0 && Number(edge_count ?? 0) > 0
      ? "graph"
      : Number(entity_count ?? 0) > 0
      ? "entities_only"
      : has_diagnosis_summary
      ? "diagnosis_summary"
      : "findings_only";

  try {
    const isInit = round_start === 1;
    const channelNames: string[] = Array.isArray(channels) && channels.length > 0
      ? channels.map((c: any) => (typeof c === "string" ? c : c.name))
      : [];

    const counts = {
      healthy: Number(current_population?.healthy ?? 150),
      diseased: Number(current_population?.diseased ?? 50),
      immune: Number(current_population?.immune ?? 60),
      mutating: Number(current_population?.mutating ?? 10),
    };

    // Bounded, self-healing generation. A truncated/invalid round no longer
    // aborts the run with a 400 — it retries, then falls back deterministically
    // and reports which rounds were degraded so the UI can be honest.
    const { batch, degradedRounds } = await generateRoundsSafe({
      disease: disease_focus,
      graphSummary: graph_summary || "",
      channels: channelNames,
      roundStart: round_start,
      batchSize: batch_size,
      totalRounds: SIM_TOTAL_ROUNDS,
      counts,
      isInit,
    });

    res.json({ ...batch, degraded_rounds: degradedRounds, totalRounds: SIM_TOTAL_ROUNDS, grounding_level: groundingLevel });
  } catch (error) {
    // Only reached for hard configuration errors (e.g. missing API key), never
    // for JSON/truncation failures — those degrade gracefully above.
    console.error("Simulate rounds error:", error);
    res.status(500).json({ error: friendlyAiError(error, "Simulation failed") });
  }
});

// ── Disease Simulation — Report Generation ────────────────────────────────────

router.post("/simulate/report", async (req, res) => {
  const { disease_focus, population_history, key_events, channel_names, graph_summary, biological_summary, degraded_rounds } = req.body;
  if (!disease_focus) return res.status(400).json({ error: "disease_focus required" });

  try {
    const degradedNote = Array.isArray(degraded_rounds) && degraded_rounds.length > 0
      ? `\nData note: ${degraded_rounds.length} of the ${SIM_TOTAL_ROUNDS} rounds were estimated deterministically (the live model was unavailable for those rounds). Treat their trajectory as approximate.`
      : "";
    const popHistory: any[] = Array.isArray(population_history) ? population_history : [];
    const finalPop = popHistory.length > 0 ? popHistory[popHistory.length - 1] : {};
    const popSummary = `Final population — Healthy: ${finalPop.healthy ?? "?"}, Diseased: ${finalPop.diseased ?? "?"}, Immune: ${finalPop.immune ?? "?"}, Mutating: ${finalPop.mutating ?? "?"}`;
    const eventsText = Array.isArray(key_events) && key_events.length > 0
      ? key_events.map((e: any) => `Round ${e.round}: ${e.text}`).join("\n")
      : "No key events recorded.";

    // Build a compact round-by-round trajectory so the AI can identify
    // inflection points across all rounds, not just the 2 milestone events.
    const trajectoryText = popHistory.length > 1
      ? popHistory
          .filter((p: any) => typeof p.round === "number")
          .map((p: any) =>
            `R${p.round}: H=${p.healthy ?? "?"} D=${p.diseased ?? "?"} I=${p.immune ?? "?"} M=${p.mutating ?? "?"}`
          )
          .join("  ")
      : "";

    const raw = await callClaude(
      "sim_report",
      `You are a medical report synthesizer. Given a ${SIM_TOTAL_ROUNDS}-round disease simulation trajectory, produce a structured clinical report as JSON.

Disease: ${disease_focus}
Biological context: ${biological_summary || graph_summary || ""}
Simulation channels: ${Array.isArray(channel_names) ? channel_names.join(", ") : "unknown"}
${popSummary}
${trajectoryText ? `Round-by-round population trajectory:\n${trajectoryText}` : ""}
Key milestone events:
${eventsText}
${degradedNote}

Produce a JSON clinical report with these exact fields:

executive_summary: string — 3-4 sentences describing the ${SIM_TOTAL_ROUNDS}-round trajectory, critical transitions, and projected outcome. Be specific about the disease mechanics observed.

turning_points: array of exactly 4-8 objects identifying the most clinically significant moments across the ${SIM_TOTAL_ROUNDS}-round run. Use the key milestone events AND inflection points you identify from the population trajectory. Each object:
  round: number (which simulation round, 1-${SIM_TOTAL_ROUNDS})
  title: string (short event title, 3-7 words)
  biological_explanation: string (1-2 sentences: what happened biologically and why it mattered)
  intervention: string (1 sentence: what clinical intervention at that round could have changed the outcome)
You MUST produce at least 4 turning points. Draw additional turning points from inflection points in the population numbers (e.g. rapid diseased-cell growth, immune surge, peak mutation count).

risk_assessment: array of risk items appropriate to ${disease_focus}, each with:
  label: string (risk category, e.g. "Metastasis Risk", "Treatment Response", "5-Year Mortality")
  probability: number 0-100 (estimated probability based on simulation)
  confidence: number 0-100 (confidence in this estimate)
Generate 5-7 disease-appropriate risk categories.

treatment_recommendations: array of exactly 3 objects, ranked by predicted impact (rank 1 = highest impact):
  rank: 1|2|3
  name: string (treatment name)
  rationale: string (2-3 sentences: why this works, what simulation evidence supports it)
  predicted_impact: string (brief outcome prediction)
  evidence_level: "High"|"Moderate"|"Low"

confidence_signals: array of 4-6 objects:
  finding: string (biological finding from simulation)
  stability: "stable"|"variable" (how consistent this finding was across rounds)
  assumption: string (optional — what assumption underlies this finding)

parallel_runs_note: string — 1 sentence about the statistical basis of these estimates.

Return ONLY valid JSON with no markdown or code blocks.`,
      `Generate the clinical simulation report for ${disease_focus}.`,
    );
    const result = JSON.parse(raw);
    if (!Array.isArray(result.turning_points)) result.turning_points = [];
    if (!Array.isArray(result.risk_assessment)) result.risk_assessment = [];
    if (!Array.isArray(result.treatment_recommendations)) result.treatment_recommendations = [];
    if (!Array.isArray(result.confidence_signals)) result.confidence_signals = [];

    // Clamp out-of-range rounds into [1, SIM_TOTAL_ROUNDS], collapse duplicate
    // rounds, and backfill to at least 4 entries. A hallucinating model can
    // return rounds like 15 or 20 on a 12-round run, which would render
    // confusing Stage 4 entries (e.g. "Round 17: Immune collapse").
    const { turningPoints, clampedCount, duplicatesRemoved } = normalizeTurningPoints(
      result.turning_points,
      SIM_TOTAL_ROUNDS,
      popHistory,
    );
    result.turning_points = turningPoints;
    if (clampedCount > 0) {
      console.warn(
        `[simulate/report] Clamped ${clampedCount} turning_point round(s) outside [1, ${SIM_TOTAL_ROUNDS}] — model hallucinated out-of-range values.`,
      );
    }
    if (duplicatesRemoved > 0) {
      console.warn(
        `[simulate/report] Deduplicated turning_points: removed ${duplicatesRemoved} duplicate round(s).`,
      );
    }

    res.json(result);
  } catch (error) {
    console.error("Simulate report error:", error);
    res.status(500).json({ error: friendlyAiError(error, "Report generation failed") });
  }
});

// ── Disease Simulation — Agent Chat ──────────────────────────────────────────

router.post("/simulate/chat", async (req, res) => {
  const { agent_id, agent_name, agent_role, agent_category, disease_focus, question, conversation_history, simulation_context } = req.body;
  if (!question?.trim()) return res.status(400).json({ error: "Question required" });

  try {
    const systemPrompt = buildSimChatSystemPrompt({
      agentId: agent_id,
      agentName: agent_name,
      agentRole: agent_role,
      diseaseFocus: disease_focus,
      simulationContext: simulation_context,
      totalRoundsFallback: SIM_TOTAL_ROUNDS,
    });

    const priorMessages = Array.isArray(conversation_history)
      ? conversation_history.slice(-8).map((m: any) => ({
          role: (m.role === "user" ? "user" : "assistant") as "user" | "assistant",
          content: m.content as string,
        }))
      : [];

    const response = await callClaude("chat", systemPrompt, question, priorMessages, false);
    res.json({ response, source: "ai_generated" });
  } catch (error) {
    // Same layered-fallback philosophy as /explain-condition and
    // /diet-chart: a failed AI call shouldn't dead-end with a bare 500.
    // There's no stored or static content to substitute for a live chat
    // reply, so the honest fallback is a plain message saying so — never an
    // invented answer from the agent.
    console.error("Simulate chat error, falling back to honest message:", error);
    res.json({
      response: "I couldn't respond right now — please try asking again in a moment.",
      source: "unavailable",
    });
  }
});

// ── Admin: jargon gap report ──────────────────────────────────────────────────

/**
 * GET /api/admin/jargon-gaps?limit=50
 *
 * Returns the top-N medical jargon tokens/phrases that have appeared in real
 * patient findings but are not yet in the glossary, sorted by frequency.
 * Reviewers act on this list from the /admin/jargon-gaps page, which promotes
 * a term straight into the glossary via POST /admin/glossary below instead of
 * hand-editing shared/glossary.ts.
 *
 * Requires an admin-allowlisted session (see requireAdmin above) — a
 * signed-in patient account is not enough.
 * Counts are persisted to the jargon_gaps table (see server/findings/jargonGaps.ts)
 * and seeded back into memory at startup, so they accumulate across server
 * restarts instead of resetting each time.
 */
router.get("/admin/jargon-gaps", requireAdmin, (req, res) => {
  const limitRaw = parseInt(String(req.query.limit ?? "50"), 10);
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 200) : 50;
  const gaps = getTopJargonGaps(limit);
  res.json({
    total_distinct: getJargonGapTotal(),
    showing: gaps.length,
    gaps,
  });
});

/**
 * POST /api/admin/glossary
 * Body: { term: string, definition: string }
 *
 * Promotes a flagged jargon-gap term into the glossary. Persists the entry
 * to the glossary_overrides table (see server/findings/glossaryAdmin.ts) and
 * removes it from the jargon-gap list, closing the loop started by
 * GET /api/admin/jargon-gaps. Requires an admin-allowlisted session.
 */
router.post("/admin/glossary", requireAdmin, async (req, res) => {
  try {
    const result = await addGlossaryEntry(req.body?.term, req.body?.definition);
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }
    res.status(201).json({ entry: result.entry });
  } catch (error) {
    console.error("Add glossary entry error:", error);
    res.status(500).json({ error: "Failed to save the new glossary entry" });
  }
});

/**
 * GET /api/glossary
 *
 * Full current glossary, including any terms promoted at runtime via
 * POST /admin/glossary since the last build. Public (definitions contain no
 * patient data) — used by the client to sync in-page tooltips with entries
 * added after the JS bundle was built, without waiting for a redeploy.
 */
router.get("/glossary", (_req, res) => {
  res.json({ glossary: GLOSSARY });
});

// ── Pay-per-use credits (CREDIT-SYSTEM-IMPLEMENTATION) ───────────────────────
// Payment provider is still undecided (Razorpay vs Stripe vs Whop) — checkout
// runs through server/credits/demoPayments.ts, a placeholder gateway that
// simulates a successful purchase with no real charge. Wallet/pricing/spend
// logic below is provider-agnostic and won't need to change when a real
// gateway is wired in.

router.get("/credits/balance", requireAuth, async (req, res) => {
  try {
    const userId = req.session.userId!;
    await ensureWallet(userId);
    const balance = await getBalance(userId);
    res.json({ balance });
  } catch (error) {
    console.error("Get credit balance error:", error);
    res.status(500).json({ error: "Failed to fetch balance" });
  }
});

router.get("/credits/packs", requireAuth, (_req, res) => {
  res.json({ packs: CREDIT_PACKS });
});

router.get("/credits/estimate", requireAuth, (req, res) => {
  const { actionType, rounds, channels } = req.query as { actionType?: string; rounds?: string; channels?: string };
  if (!actionType) return res.status(400).json({ error: "actionType required" });
  const cost = costForAction(
    actionType,
    rounds ? { rounds: Number(rounds), channels: Number(channels ?? 1) } : undefined,
  );
  // Variable-cost actions (currently just the simulation run) get a
  // server-issued quote alongside the number shown to the patient — /spend
  // must present it and is charged exactly this amount, never a freshly
  // recomputed one, so what's displayed can never drift from what's
  // debited. Flat-cost actions don't need this: their price can't vary
  // between the estimate and spend calls.
  if (actionType === "simulation_run") {
    const { quoteId, expiresAt } = issueQuote(req.session.userId!, actionType, cost);
    return res.json({ cost, quoteId, expiresAt });
  }
  res.json({ cost });
});

router.post("/credits/orders", requireAuth, async (req, res) => {
  try {
    const { packId } = req.body as { packId: string };
    if (!CREDIT_PACKS[packId]) return res.status(400).json({ error: "Invalid pack" });
    const order = await createDemoOrder(req.session.userId!, packId);
    res.json(order);
  } catch (error) {
    console.error("Create credit order error:", error);
    res.status(500).json({ error: "Failed to create order" });
  }
});

// DEMO: in a real integration this would verify a payment-gateway signature
// (or run from that gateway's webhook) before crediting anything. There is no
// real charge behind this order, so it "confirms" unconditionally — but still
// server-side, and still idempotent (an order can only ever be captured once).
router.post("/credits/confirm", requireAuth, async (req, res) => {
  try {
    const { orderId } = req.body as { orderId: string };
    if (!orderId) return res.status(400).json({ error: "orderId required" });
    const result = await confirmDemoOrder(req.session.userId!, orderId);
    if (!result.ok) return res.status(400).json({ error: result.error ?? "Could not confirm order" });
    res.json({ status: "paid", balance: result.balance });
  } catch (error) {
    console.error("Confirm credit order error:", error);
    res.status(500).json({ error: "Failed to confirm order" });
  }
});

// Called before starting a paid action (simulation run, interrogate chat,
// extra report analysis) — the client shows PriceConfirmDialog first with the
// same /credits/estimate cost, then calls this to actually deduct it.
router.post("/credits/spend", requireAuth, async (req, res) => {
  try {
    const { actionType, referenceId, rounds, channels, quoteId } = req.body as {
      actionType?: string; referenceId?: string; rounds?: number; channels?: number; quoteId?: string;
    };
    if (!actionType || !referenceId) return res.status(400).json({ error: "actionType and referenceId required" });

    // Idempotency: a client that got a network/server error can't tell
    // whether the debit actually landed before the response was lost, so it
    // retries with the SAME referenceId. If a spend for this exact
    // (user, actionType, referenceId) already exists, replay that result
    // instead of charging again — this is what makes "just retry" safe
    // rather than a potential double charge.
    const existingSpend = await db
      .select({ amount: creditTransactions.amount })
      .from(creditTransactions)
      .where(
        and(
          eq(creditTransactions.user_id, req.session.userId!),
          eq(creditTransactions.action_type, actionType),
          eq(creditTransactions.reference_id, referenceId),
          eq(creditTransactions.kind, "spend"),
        ),
      )
      .limit(1);
    if (existingSpend.length > 0) {
      const balance = await getBalance(req.session.userId!);
      return res.json({ status: "spent", balance, cost: -Number(existingSpend[0].amount) });
    }

    const liveCost = costForAction(actionType, rounds ? { rounds, channels: channels ?? 1 } : undefined);

    let cost = liveCost;
    // Variable-cost actions must present the exact quote the patient was
    // shown — redeemQuote charges that pinned amount and refuses (rather
    // than silently falling back to `liveCost`) if it's missing, expired,
    // already used, or no longer matches the live price, so the client can
    // re-quote and get fresh consent instead of this route ever debiting a
    // number the patient never saw.
    if (actionType === "simulation_run") {
      if (!quoteId) return res.status(400).json({ error: "quoteId required for this action" });
      const redeemed = redeemQuote(quoteId, req.session.userId!, actionType, liveCost);
      if (redeemed === null) {
        return res.status(409).json({ error: "Price quote expired or changed", cost: liveCost });
      }
      cost = redeemed;
    }

    const result = await spendCredits(req.session.userId!, cost, actionType, referenceId);
    if (!result.ok) {
      return res.status(402).json({ error: "Insufficient credits", balance: result.balance, required: cost });
    }
    res.json({ status: "spent", balance: result.balance, cost });
  } catch (error) {
    console.error("Spend credits error:", error);
    res.status(500).json({ error: "Failed to spend credits" });
  }
});

router.post("/reports/:reportId/unlock-insights", requireAuth, async (req, res) => {
  try {
    const { reportId } = req.params;
    const report = await getHealthReportById(reportId);
    if (!report) return res.status(404).json({ error: "Report not found" });
    if (report.email?.toLowerCase() !== req.session.email) {
      return res.status(403).json({ error: "Access denied" });
    }

    // Already unlocked (e.g. re-opened after a previous unlock) — return the
    // full report at no extra cost instead of charging a second time.
    if (report.insights_unlocked) {
      const { password_hash: _ph, ...safeReport } = report;
      return res.json({ status: "unlocked", already: true, report: redactReportInsights(safeReport) });
    }

    const result = await spendCredits(req.session.userId!, ACTION_COST.unlock_insights, "unlock_insights", reportId);
    if (!result.ok) {
      return res.status(402).json({ error: "Insufficient credits", balance: result.balance, required: ACTION_COST.unlock_insights });
    }

    await db.update(healthReports).set({ insights_unlocked: true }).where(eq(healthReports.id, reportId));
    const updated = await getHealthReportById(reportId);
    const { password_hash: _ph, ...safeReport } = updated!;
    res.json({ status: "unlocked", balance: result.balance, report: redactReportInsights(safeReport) });
  } catch (error) {
    console.error("Unlock insights error:", error);
    res.status(500).json({ error: "Failed to unlock insights" });
  }
});

export default router;
