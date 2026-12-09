import { pgTable, text, jsonb, integer, timestamp, date, decimal, boolean, serial, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  password_hash: text("password_hash").notNull(),
  // User-level fallback for the weekly check-in email preference. Diet chart
  // rows carry their own flag, but a patient with no chart yet must still be
  // able to persist an opt-out (the toggle shows even before a chart exists).
  email_reminders_enabled: boolean("email_reminders_enabled").notNull().default(false),
  last_active_at: timestamp("last_active_at", { withTimezone: true }).notNull().defaultNow(),
  retention_warning_at: timestamp("retention_warning_at", { withTimezone: true }),
  // Minimal delivery/retry metadata for the current inactivity cycle. Never
  // includes the email body, patient details, or raw provider errors.
  retention_warning_delivery: jsonb("retention_warning_delivery"),
  reminder_opted_in_at: timestamp("reminder_opted_in_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Patient identity guard: one profile per real person under an account, so a
// spouse's or child's report can never silently land in someone else's
// history and corrupt age-based severity or trend comparisons. `relationship`
// is a free-text label ("self", "spouse", "child", ...) purely for display —
// it plays no role in matching or access control. There is intentionally no
// profile-count limit here: that is a future billing concern, out of scope
// for this table.
export const patientProfiles = pgTable("patient_profiles", {
  id: serial("id").primaryKey(),
  user_id: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  display_name: text("display_name").notNull(),
  // Lowercased/whitespace-collapsed form of display_name, used for cheap
  // deterministic name-similarity matching against newly extracted reports.
  normalized_name: text("normalized_name").notNull(),
  approx_age: integer("approx_age"),
  // Normalized "male"/"female" when a report explicitly stated it — used as a
  // tie-breaking identity signal when two family members share a first name.
  sex: text("sex"),
  relationship: text("relationship").notNull().default("self"),
  is_primary: boolean("is_primary").notNull().default(false),
  // One-time "these reports look like more than one person" nudge is
  // dismissible per-profile so it never nags on every login once addressed.
  mixed_warning_dismissed: boolean("mixed_warning_dismissed").notNull().default(false),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  userIdIndex: index("patient_profiles_user_id_idx").on(table.user_id),
}));

export type PatientProfile = typeof patientProfiles.$inferSelect;
export type InsertPatientProfile = typeof patientProfiles.$inferInsert;

export const healthReports = pgTable("health_reports", {
  id: text("id").primaryKey().default("gen_random_uuid()"),
  report_type: text("report_type").notNull(),
  file_name: text("file_name").notNull(),
  file_type: text("file_type").notNull(),
  file_url: text("file_url"),
  patient_name: text("patient_name"),
  patient_age: text("patient_age"),
  // Which family member this report belongs to. Nullable so existing rows
  // (pre-dating this feature) and reports whose identity match came back
  // "different_person" (held pending user resolution — see identity_review)
  // are never forced into the wrong profile just to satisfy a NOT NULL.
  profile_id: integer("profile_id").references(() => patientProfiles.id),
  // Deterministic identity-match outcome captured at upload time, e.g.
  // { confidence: "uncertain" | "different_person", matchedProfileId, reasons: string[] }.
  // Cleared once a human confirms/reassigns the profile. Never used to block
  // an upload — only to drive the client's confirm/mismatch dialog.
  identity_review: jsonb("identity_review"),
  analysis_data: jsonb("analysis_data"),
  report_date: date("report_date"),
  analysis_date: timestamp("analysis_date", { withTimezone: true }).defaultNow(),
  lab_provider: text("lab_provider"),
  referred_by_doctor: text("referred_by_doctor"),
  ai_accuracy_percentage: integer("ai_accuracy_percentage"),
  key_insights: jsonb("key_insights"),
  first_name: text("first_name"),
  last_name: text("last_name"),
  email: text("email"),
  user_id: integer("user_id").references(() => users.id),
  preferred_language: text("preferred_language").default("English"),
  password_hash: text("password_hash"),
  terms_accepted_at: timestamp("terms_accepted_at", { withTimezone: true }),
  processing_consent_id: text("processing_consent_id"),
  // ── Decoupled analysis queue ────────────────────────────────────────────
  // A report can be saved (and its owning account created) before the AI
  // analysis has finished. "complete" is the default so every pre-existing
  // row — which already has analysis_data — is never mistaken for pending
  // work; only rows explicitly inserted as "queued" are ever picked up by
  // the background processor.
  analysis_status: text("analysis_status").notNull().default("complete"),
  analysis_attempts: integer("analysis_attempts").notNull().default(0),
  analysis_provider: text("analysis_provider"),
  analysis_error: text("analysis_error"),
  analysis_last_attempt_at: timestamp("analysis_last_attempt_at", { withTimezone: true }),
  // Raw extracted report text, kept only while a report is queued/processing
  // so the background job can (re)run analysis; cleared once complete.
  analysis_raw_text: text("analysis_raw_text"),
  analysis_is_image_based: boolean("analysis_is_image_based").notNull().default(false),
  // Pay-per-use credits (CREDIT-SYSTEM-IMPLEMENTATION): once true, the deeper
  // "why it happens" / diet chart / future outlook sections for every finding
  // on this report are served in full. False forever for a report that was
  // never unlocked — never re-locked once true.
  insights_unlocked: boolean("insights_unlocked").notNull().default(false),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
}, (table) => ({
  userIdIndex: index("health_reports_user_id_idx").on(table.user_id),
  analysisStatusIndex: index("health_reports_analysis_status_idx").on(table.analysis_status),
  profileIdIndex: index("health_reports_profile_id_idx").on(table.profile_id),
}));

export const reportFindings = pgTable("report_findings", {
  id: text("id").primaryKey().default("gen_random_uuid()"),
  report_id: text("report_id").references(() => healthReports.id, { onDelete: "cascade" }),
  parameter: text("parameter").notNull(),
  value: text("value").notNull(),
  normal_range: text("normal_range").notNull(),
  status: text("status").notNull(),
  explanation: text("explanation").notNull(),
  precautions: jsonb("precautions").default([]),
  diet_recommendations: jsonb("diet_recommendations").default([]),
  risks: jsonb("risks").default([]),
  future_analysis: text("future_analysis"),
  severity_tag: text("severity_tag"),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

// ── Pay-per-use credits (CREDIT-SYSTEM-IMPLEMENTATION) ───────────────────────
// One wallet per user. Balance is only ever mutated through the atomic
// UPDATE ... WHERE balance >= $amount in server/credits/wallet.ts — never a
// separate SELECT-then-UPDATE, which would race under concurrent requests.
export const creditWallets = pgTable("credit_wallets", {
  user_id: integer("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  balance: decimal("balance", { precision: 10, scale: 2 }).notNull().default("0"),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Append-only ledger — every balance change (purchase, spend, refund, signup
// bonus) gets a row here, so the wallet balance is always independently
// reconstructable/auditable from history.
export const creditTransactions = pgTable("credit_transactions", {
  id: text("id").primaryKey().default("gen_random_uuid()"),
  user_id: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // purchase | spend | refund | signup_bonus
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(), // positive for purchase/refund/bonus, negative for spend
  action_type: text("action_type"), // simulation_run | interrogate_chat | extra_report | unlock_insights | null for purchases
  reference_id: text("reference_id"), // simulation run id, order id, report id, etc.
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  userCreatedIndex: index("credit_transactions_user_created_idx").on(table.user_id, table.created_at),
}));

// One row per checkout attempt. `provider` is "demo" until a real payment
// gateway (Razorpay/Stripe/Whop — still undecided) is wired in; swapping the
// provider only touches server/credits/demoPayments.ts, not this table or the
// wallet logic.
export const paymentOrders = pgTable("payment_orders", {
  id: text("id").primaryKey().default("gen_random_uuid()"),
  user_id: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  provider: text("provider").notNull().default("demo"),
  provider_order_id: text("provider_order_id").notNull().unique(),
  pack_id: text("pack_id").notNull(),
  credits: decimal("credits", { precision: 10, scale: 2 }).notNull(),
  amount_paise: integer("amount_paise").notNull(),
  status: text("status").notNull().default("created"), // created | paid | failed
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const appointments = pgTable("appointments", {
  id: text("id").primaryKey().default("gen_random_uuid()"),
  patient_name: text("patient_name").notNull(),
  patient_email: text("patient_email").notNull(),
  patient_phone: text("patient_phone").notNull(),
  doctor_id: text("doctor_id").notNull(),
  doctor_name: text("doctor_name").notNull(),
  specialization: text("specialization").notNull(),
  hospital: text("hospital").notNull(),
  appointment_date: date("appointment_date").notNull(),
  appointment_time: text("appointment_time").notNull(),
  status: text("status").notNull().default("pending"),
  notes: text("notes"),
  report_id: text("report_id").references(() => healthReports.id, { onDelete: "set null" }),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  token: text("token").notNull().unique(),
  expires_at: timestamp("expires_at", { withTimezone: true }).notNull(),
  used: boolean("used").notNull().default(false),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const dietCharts = pgTable("diet_charts", {
  id: text("id").primaryKey(),
  report_id: text("report_id").references(() => healthReports.id, { onDelete: "cascade" }),
  patient_name: text("patient_name"),
  patient_email: text("patient_email"),
  chart_data: jsonb("chart_data").notNull(),
  email_reminders_enabled: boolean("email_reminders_enabled").notNull().default(false),
  last_checkin_sent_at: timestamp("last_checkin_sent_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const dietProgress = pgTable("diet_progress", {
  id: text("id").primaryKey(),
  patient_email: text("patient_email").notNull().unique(),
  start_date: date("start_date").notNull(),
  milestones: jsonb("milestones").notNull().default({}),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

// Disease Simulation Framework progress, persisted server-side instead of
// only in React/localStorage — a session drop or ordinary logout must never
// lose it. One run per report (a report may later grow multiple runs — e.g.
// "if nothing changes" vs "with treatment" scenario forks — hence a separate
// table rather than columns on health_reports).
export const simulationRuns = pgTable("simulation_runs", {
  id: text("id").primaryKey().default("gen_random_uuid()"),
  report_id: text("report_id").notNull().references(() => healthReports.id, { onDelete: "cascade" }),
  user_id: integer("user_id").notNull().references(() => users.id),

  current_stage: integer("current_stage").notNull().default(1),
  max_stage_reached: integer("max_stage_reached").notNull().default(1),

  ontology_data: jsonb("ontology_data"),
  graph_data: jsonb("graph_data"),
  simulation_data: jsonb("simulation_data"),
  // What Stage 3 actually ran on: "graph" (normal case, full entity
  // relationship graph), "entities_only" (graph came back empty but Ontology
  // extraction found real entities), or "findings_only" (neither graph nor
  // entities existed, so the simulation ran directly off the report's
  // extracted findings). Defaults to "graph" so every pre-existing run —
  // which necessarily predates this column — is never mislabeled as degraded.
  grounding_level: text("grounding_level").notNull().default("graph"),
  // In-progress round-by-round snapshot from an unfinished simulation run
  // (Stage 3), so a session drop mid-run resumes from the last round instead
  // of restarting. Cleared once the run completes into simulation_data.
  simulation_in_progress: jsonb("simulation_in_progress"),
  report_data: jsonb("report_data"),
  interrogate_history: jsonb("interrogate_history"),

  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  reportIdIndex: index("simulation_runs_report_id_idx").on(table.report_id),
  userIdIndex: index("simulation_runs_user_id_idx").on(table.user_id),
}));

export type SimulationRun = typeof simulationRuns.$inferSelect;

// Content-addressed cache of AI report analyses. Keyed by a hash of
// (language + report text) so re-uploading or retrying the same report is free
// — no repeat Groq call for an identical result.
export const aiAnalysisCache = pgTable("ai_analysis_cache", {
  owner_key: text("owner_key"),
  processing_consent_id: text("processing_consent_id"),
  content_hash: text("content_hash").primaryKey(),
  result: jsonb("result").notNull(),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export type AiAnalysisCache = typeof aiAnalysisCache.$inferSelect;

// Content-addressed cache of translated report payloads. Keyed by a hash of
// (targetLanguage + the exact findings/keyInsights/overviewSubtitle JSON) so
// re-viewing or re-opening the same report in the same language is free — no
// repeat Groq call for an identical translation. Mirrors ai_analysis_cache.
export const translationCache = pgTable("translation_cache", {
  owner_key: text("owner_key"),
  processing_consent_id: text("processing_consent_id"),
  content_hash: text("content_hash").primaryKey(),
  target_language: text("target_language").notNull(),
  result: jsonb("result").notNull(),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export type TranslationCacheRow = typeof translationCache.$inferSelect;

// Async task record for /api/translate's 202-Accepted pattern: a translation
// cache miss returns immediately with a taskId instead of blocking the
// request for the full AI call, and the client polls GET
// /api/translate/status/:id. Status vocabulary matches health_reports'
// analysis_status ("queued" | "processing" | "complete" | "failed") for
// consistency with the existing decoupled analysis queue.
export const translationTasks = pgTable("translation_tasks", {
  owner_key: text("owner_key"),
  processing_consent_id: text("processing_consent_id"),
  id: text("id").primaryKey().default("gen_random_uuid()"),
  content_hash: text("content_hash").notNull(),
  target_language: text("target_language").notNull(),
  status: text("status").notNull().default("queued"),
  result: jsonb("result"),
  error: text("error"),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  completed_at: timestamp("completed_at", { withTimezone: true }),
}, (table) => ({
  statusIndex: index("translation_tasks_status_idx").on(table.status),
}));

export type TranslationTask = typeof translationTasks.$inferSelect;

// Consent evidence deliberately excludes report contents, IP addresses and IDs.
export const privacyConsents = pgTable("privacy_consents", {
  id: text("id").primaryKey(),
  owner_key: text("owner_key").notNull(),
  user_id: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
  version: text("version").notNull(),
  subject: text("subject").notNull(),
  profile_id: integer("profile_id").references(() => patientProfiles.id, { onDelete: "cascade" }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  withdrawn_at: timestamp("withdrawn_at", { withTimezone: true }),
});

export const privacyRequests = pgTable("privacy_requests", {
  id: text("id").primaryKey(),
  user_id: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  details: text("details").notNull(),
  profile_id: integer("profile_id").references(() => patientProfiles.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("received"),
  response: text("response"),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  due_at: timestamp("due_at", { withTimezone: true }).notNull(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const guardianVerifications = pgTable("guardian_verifications", {
  profile_id: integer("profile_id").primaryKey().references(() => patientProfiles.id, { onDelete: "cascade" }),
  user_id: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  request_id: text("request_id").notNull().references(() => privacyRequests.id, { onDelete: "cascade" }),
  verified_by: integer("verified_by").notNull().references(() => users.id),
  verification_reference: text("verification_reference").notNull(),
  verified_at: timestamp("verified_at", { withTimezone: true }).notNull().defaultNow(),
  revoked_at: timestamp("revoked_at", { withTimezone: true }),
});

export const privateUploads = pgTable("private_uploads", {
  filename: text("filename").primaryKey(),
  owner_key: text("owner_key").notNull(),
  user_id: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
  consent_id: text("consent_id").notNull().references(() => privacyConsents.id, { onDelete: "cascade" }),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Persisted jargon-gap accumulator (server/findings/jargonGaps.ts). Counts
// must survive a server restart or low-frequency-but-real jargon terms would
// never accumulate enough hits across sessions to be noticed by a reviewer.
export const jargonGaps = pgTable("jargon_gaps", {
  term: text("term").primaryKey(),
  count: integer("count").notNull().default(0),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type JargonGap = typeof jargonGaps.$inferSelect;

// Glossary entries promoted at runtime from the jargon-gap admin review page
// (server/findings/glossaryAdmin.ts). The base glossary ships as a static
// array in shared/glossary.ts; a running server has no guarantee of a
// writable, source-adjacent filesystem in production, so runtime additions
// are persisted here instead of being spliced into that source file. Loaded
// back into the in-memory GLOSSARY array/GLOSSARY_MAP at server startup —
// same pattern as jargonGaps — so a promoted term survives a restart and a
// redeploy.
export const glossaryOverrides = pgTable("glossary_overrides", {
  term: text("term").primaryKey(),
  definition: text("definition").notNull(),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type GlossaryOverride = typeof glossaryOverrides.$inferSelect;

export type DietChart = typeof dietCharts.$inferSelect;
export type InsertDietChart = typeof dietCharts.$inferInsert;

export type DietProgressRecord = typeof dietProgress.$inferSelect;

export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;

export const insertHealthReportSchema = createInsertSchema(healthReports).omit({
  created_at: true,
  updated_at: true,
  analysis_date: true,
});

export const insertAppointmentSchema = createInsertSchema(appointments).omit({
  created_at: true,
  updated_at: true,
});

export type HealthReport = typeof healthReports.$inferSelect;
export type InsertHealthReport = z.infer<typeof insertHealthReportSchema>;
export type User = typeof users.$inferSelect;
export type Appointment = typeof appointments.$inferSelect;
export type InsertAppointment = z.infer<typeof insertAppointmentSchema>;
