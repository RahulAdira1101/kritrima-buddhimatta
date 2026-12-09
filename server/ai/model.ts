/**
 * Central Groq model routing + token budgeting — the single AI gateway.
 *
 * Every AI task in the app is described by a `Task` with a **tier** (which
 * provider chain / models it may run on) and a **reasoning** level (how hard
 * it may deliberate within that chain), and every Groq call MUST go through
 * `callGroq` so that:
 *  - capability and effort both follow the task's actual nature, not a
 *    single "big model vs small model" knob: Tier 1 → 20B for rephrasing
 *    established facts (its own separate per-model daily budget); Tier 2 →
 *    27B with moderate reasoning for a single fact's causal explanation;
 *    Tier 3 → 120B, either minimal reasoning for large structured extraction
 *    or deep reasoning for genuine multi-step simulation reasoning; Tier 4 →
 *    120B + Claude for independent-vendor verification;
 *  - work that was never a language problem (OCR, PDF extraction, range
 *    comparison, severity banding, population math) is **Tier 0** and throws if
 *    anyone ever routes it through the model — it must be computed in code;
 *  - no call omits `max_tokens` (an uncapped call produced a runaway in the logs);
 *  - usage is logged per call (with its tier and reasoning level) so both cost
 *    and deliberation depth are visible;
 *  - every `Task` MUST declare `tier` and `reasoning` explicitly in `TASKS`
 *    below (TypeScript's `Record<Task, TaskSpec>` won't compile otherwise) —
 *    classifying a new task's severity is a reviewed decision made once, not
 *    something the router infers silently at runtime.
 */

import { BUDGET_COOLDOWN_MS, isBudgetExhaustedError, isCapacityError, isOpen, reset, trip, type ProviderId } from "./circuitBreaker.js";
import { callClaude } from "./providers.js";

/**
 * Routing groups — NOT a difficulty scale by themselves. Each one picks a
 * provider chain (which accounts/models a task may fall through across);
 * how hard the model actually thinks within that chain is `reasoning` below.
 *  - 0: deterministic, must never reach a model (guard throws).
 *  - 1: light/instant — 20B only, two Groq accounts, never falls through to
 *       Claude (paying clinical-model cost for a caption defeats the point).
 *  - 2: reasoning — starts on the 27B mid model (dedicated per-model daily
 *       budget), escalates to the 120B clinical slots and finally Claude if
 *       the mid model's tighter per-minute output budget is exhausted.
 *  - 3: deep/heavy — 120B only, then Claude. Covers both large structured
 *       extraction (report_analysis, diet_chart, ontology, graph — reasoning
 *       must stay "minimal" here or hidden reasoning tokens truncate the
 *       visible JSON, see TASKS below) and genuine multi-step reasoning over
 *       an evolving simulation (reasoning "deep").
 *  - 4: verification — Claude first (an independent vendor from whichever
 *       slot wrote the primary answer), degrading to the clinical Groq slots.
 */
export type Tier = 0 | 1 | 2 | 3 | 4;

/**
 * How much step-by-step deliberation a task is allowed before answering —
 * decoupled from `tier` because the same physical model can run at more than
 * one reasoning level, and a fallback slot mid-chain may be a different
 * model than the one the task started on. This is the axis the orchestrator
 * actually uses to answer "how hard should the model think", per the task's
 * severity/nature:
 *  - "minimal": rephrase or extract already-established facts. No
 *    deliberation budget is reserved — for large structured-JSON tasks this
 *    is a hard requirement, not a cost optimization (see TASKS below).
 *  - "moderate": reason about a single fact in isolation (what a finding
 *    means and why it happens) — worth genuine thought, not worth 120B cost.
 *  - "deep": reason about an evolving multi-entity system across state
 *    (a simulation round, or synthesizing a full run) — the one class of
 *    task in this app where more thinking materially changes answer quality.
 */
export type ReasoningLevel = "minimal" | "moderate" | "deep";

/** Extra completion-token headroom reserved for hidden reasoning tokens on
 * top of a task's visible-output `maxTokens`. Raising `reasoning` without
 * this headroom regresses the exact bug already fixed once (see
 * jspdf/pdf-standard14 sibling comments elsewhere in this app's history):
 * a model can spend its entire max_tokens budget "thinking" and return
 * `json_validate_failed` / "max completion tokens reached before generating
 * a valid document" with zero usable content. Measured empirically against
 * both openai/gpt-oss-120b and qwen/qwen3.6-27b — see the reasoning-lane
 * routing tests. */
const REASONING_HEADROOM: Record<ReasoningLevel, number> = {
  minimal: 0,
  moderate: 900,
  deep: 1600,
};

/**
 * Maps an abstract `ReasoningLevel` to the literal `reasoning_effort` value
 * a given model accepts. Groq's `openai/gpt-oss-*` family uses a 3-point
 * scale (low/medium/high); `qwen/qwen3.6-27b` only accepts "none" (no
 * thinking) or "default" (its own thinking mode) — anything else is a 400.
 */
function reasoningEffortFor(model: string, level: ReasoningLevel): "low" | "medium" | "high" | "none" | "default" {
  if (model.startsWith("qwen/")) return level === "minimal" ? "none" : "default";
  return level === "minimal" ? "low" : level === "moderate" ? "medium" : "high";
}

export type Task =
  // ── Tier 0 — deterministic, MUST NOT reach a model (guard throws) ──────────
  | "ocr"                // scanned-page OCR — Tesseract.js, client-side
  | "pdf_extract"        // PDF text extraction — pdfjs-dist, client-side
  | "range_compare"      // value vs reference range — arithmetic
  | "severity_band"      // threshold → severity tag — code
  | "population_math"    // simulation counts across rounds — applyDelta()
  // ── Tier 1 — light/instant (20B): rephrasing already-established facts ─────
  | "translation"        // translate already-approved copy (separate budget)
  | "chat"               // conversational agent replies, grounded in given facts
  | "normal_summary"     // friendly summary of an already-verified normal report
  | "finding_plain_language" // plain headline for a categorical/descriptive finding (e.g. imaging)
  // ── Tier 2 — reasoning (27B, moderate effort): a single fact, explained ─────
  | "plain_explanation"  // "what is this and why did it happen" for one finding
  // ── Tier 3 — deep/heavy (120B): large extraction (minimal effort) or ───────
  // ─────────────────── genuine multi-step reasoning (deep effort) ───────────
  | "report_analysis"    // large structured extraction over full clinical text
  | "diet_chart"         // structured therapeutic plan from findings
  | "ontology"           // biomedical entity extraction
  | "graph"              // knowledge-graph construction
  | "simulation_round"   // reasons about an evolving multi-entity system state
  | "sim_report"         // clinical synthesis of a full simulation run
  // ── Tier 4 — verification pass (urgent findings only) ──────────────────────
  | "verify_output";     // second, independent-vendor pass: analysis vs source values

// llama-3.3-70b-versatile and llama-3.1-8b-instant were both decommissioned by
// Groq (confirmed 23 Aug 2026 — GET /v1/models no longer lists either, and
// every call was 404ing with model_not_found). openai/gpt-oss-* are Groq's
// current equivalents at the same two capability tiers. qwen/qwen3.6-27b
// (added for the reasoning lane below) sits between them in capability and
// has its own, much tighter per-minute output-token budget on this account
// tier — expect it to trip into cooldown and fall through to the clinical
// slots more often than the other two models do.
const HEAVY = "openai/gpt-oss-120b";
const MID = "qwen/qwen3.6-27b";
const LIGHT = "openai/gpt-oss-20b";

// Exported so checkModelHealth.ts can verify these IDs are still active on
// Groq without duplicating them — this file remains the one place a model ID
// is written down; everything else (TASKS below, the health check) references
// it by name.
export const MODELS = { light: LIGHT, mid: MID, clinical: HEAVY } as const;

interface TaskSpec {
  tier: Tier;
  /** null = no model permitted; routing it through the gateway throws. */
  model: string | null;
  /** Hard ceiling on VISIBLE output. 0 for Tier 0. Sits above expected
   * output — the real size control is asking for less in the prompt, not
   * raising this. The actual request sent to the provider adds
   * REASONING_HEADROOM[reasoning] on top, so this value alone always
   * describes the content budget regardless of reasoning level. */
  maxTokens: number;
  /** How hard the model may deliberate before answering — see
   * `ReasoningLevel` above. Every task must declare this explicitly; there
   * is deliberately no default, so classifying a new task's severity is a
   * decision made once, in review, rather than inferred silently at runtime. */
  reasoning: ReasoningLevel;
}

export const TASKS: Record<Task, TaskSpec> = {
  // Tier 0 — never a language problem.
  ocr:             { tier: 0, model: null, maxTokens: 0, reasoning: "minimal" },
  pdf_extract:     { tier: 0, model: null, maxTokens: 0, reasoning: "minimal" },
  range_compare:   { tier: 0, model: null, maxTokens: 0, reasoning: "minimal" },
  severity_band:   { tier: 0, model: null, maxTokens: 0, reasoning: "minimal" },
  population_math: { tier: 0, model: null, maxTokens: 0, reasoning: "minimal" },

  // Tier 1 — light/instant. Rephrasing or summarizing facts that are already
  // fully established elsewhere; no benefit to spending a deliberation budget.
  translation:             { tier: 1, model: LIGHT, maxTokens: 5000, reasoning: "minimal" },
  chat:                    { tier: 1, model: LIGHT, maxTokens: 400,  reasoning: "minimal" },
  normal_summary:          { tier: 1, model: LIGHT, maxTokens: 350,  reasoning: "minimal" },
  finding_plain_language:  { tier: 1, model: LIGHT, maxTokens: 300,  reasoning: "minimal" },

  // Tier 2 — reasoning. "What is this, and why did it happen" for one
  // isolated finding is a genuine (if small) reasoning problem — worth a
  // dedicated deliberation budget, but not worth the 120B model's cost.
  plain_explanation: { tier: 2, model: MID, maxTokens: 400, reasoning: "moderate" },

  // Tier 3 — deep/heavy. Two different jobs share this tier for capability
  // (both need the 120B model's clinical judgment), but need OPPOSITE
  // reasoning levels:
  //   - Large structured extraction (report_analysis, diet_chart, ontology,
  //     graph) MUST stay "minimal" — hidden reasoning tokens compete with the
  //     visible JSON for the same completion budget, and a dense multi-page
  //     report already needs its full maxTokens just for enumeration. Raising
  //     this reproduces a bug already fixed once: silent JSON truncation.
  //   - Reasoning over an evolving simulation (simulation_round, sim_report)
  //     is the one place in this app where deliberate multi-step reasoning
  //     materially changes answer quality, so it gets "deep".
  //
  // report_analysis keeps a high ceiling because it must extract EVERY
  // finding of a multi-organ report in one call; lowering it would truncate
  // long reports. Raised from 4000: a dense multi-page report (e.g. 11
  // pages) can produce 30+ findings, each ~150-250 output tokens — 4000
  // truncated the JSON well before the later pages' findings were written
  // out, even once the full report text reached the model as input.
  report_analysis:  { tier: 3, model: HEAVY, maxTokens: 8000, reasoning: "minimal" },
  diet_chart:       { tier: 3, model: HEAVY, maxTokens: 4000, reasoning: "minimal" },
  ontology:         { tier: 3, model: HEAVY, maxTokens: 4096, reasoning: "minimal" },
  graph:            { tier: 3, model: HEAVY, maxTokens: 3000, reasoning: "minimal" },
  simulation_round: { tier: 3, model: HEAVY, maxTokens: 1600, reasoning: "deep" },
  sim_report:       { tier: 3, model: HEAVY, maxTokens: 3000, reasoning: "deep" },

  // Tier 4 — verification. Small, exact output (a consistency verdict) with
  // no room in its budget for deliberation — its safety value comes from
  // running on an independent vendor, not from thinking longer.
  verify_output:    { tier: 4, model: HEAVY, maxTokens: 400, reasoning: "minimal" },
};

export const tierFor = (t: Task) => TASKS[t].tier;
export const modelFor = (t: Task) => TASKS[t].model;
export const maxTokensFor = (t: Task) => TASKS[t].maxTokens;
export const reasoningFor = (t: Task) => TASKS[t].reasoning;

let cachedClient: any = null;
let cachedBackupClient: any = null;
async function getClient() {
  if (cachedClient) return cachedClient;
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error("Groq API key not configured");
  const OpenAI = (await import("openai")).default;
  cachedClient = new OpenAI({ apiKey, baseURL: "https://api.groq.com/openai/v1" });
  return cachedClient;
}

/** Second Groq account, used only as a fallback once the primary key's daily
 * token quota (TPD) is exhausted for a model — a distinct account has its own
 * separate daily budget. Optional: if unset, callers just see the original error. */
async function getBackupClient() {
  if (cachedBackupClient) return cachedBackupClient;
  const apiKey = process.env.GROQ_API_KEY_2;
  if (!apiKey) return null;
  const OpenAI = (await import("openai")).default;
  cachedBackupClient = new OpenAI({ apiKey, baseURL: "https://api.groq.com/openai/v1" });
  return cachedBackupClient;
}

/**
 * 5-slot orchestration (extends the 3-provider chain above with an explicit,
 * single-source tier→chain mapping — see FIVE-LLM-ORCHESTRATION.md).
 *
 * Slot naming is (account)_(budget class): groqA/groqB are the two Groq
 * accounts above; light/clinical are the two *separate* per-model daily
 * quotas Groq tracks. `TIER_CHAINS` is the ONLY place that decides routing
 * order — change it here, nowhere else in this file.
 */
const TIER_CHAINS: Record<1 | 2 | 3 | 4, ProviderId[]> = {
  // Tier 1 never falls through to Claude: paying for clinical-model cost on
  // captions/translations defeats the point of having a cheap tier at all.
  1: ["groqA_light", "groqB_light"],
  // Tier 2 (reasoning) starts on the dedicated mid-model slots. That model's
  // per-minute output budget is much tighter than the other two, so this
  // chain is expected to fall through to the clinical slots regularly —
  // escalating to a MORE capable model on exhaustion is always safe, unlike
  // degrading down to the light model would be.
  2: ["groqA_mid", "groqB_mid", "groqA_clinical", "groqB_clinical", "claude"],
  3: ["groqA_clinical", "groqB_clinical", "claude"],
  // Tier 4 is verification (verify_output): it exists specifically to give a
  // second, independent opinion on the primary answer, so it tries Claude
  // first — a different vendor from the one that wrote the answer.
  //
  // It no longer STOPS there. A single-slot chain meant that whenever Claude
  // was unavailable (no key, no credit, rate-limited) every critical finding
  // went completely unverified, which is a worse outcome than a check that
  // shares a vendor with the analysis. So it degrades to the *secondary* Groq
  // account first — that account did not serve the Tier-3 answer being
  // checked, since Tier 3 starts at groqA_clinical — and only then to the
  // primary account. Callers read `providerRef` to see which slot actually
  // served the check and record a non-Claude one as a degraded verification.
  4: ["claude", "groqB_clinical", "groqA_clinical"],
};

/** Which physical model a given Groq slot runs — decoupled from the task's
 * "home" model because a reasoning-tier task that starts on the mid model
 * escalates to the clinical model mid-chain on the SAME task. `claude` isn't
 * listed: its model is fixed inside providers.ts and this map is only
 * consulted for Groq slots. */
const SLOT_MODEL: Record<Exclude<ProviderId, "claude">, string> = {
  groqA_light: LIGHT,
  groqB_light: LIGHT,
  groqA_mid: MID,
  groqB_mid: MID,
  groqA_clinical: HEAVY,
  groqB_clinical: HEAVY,
};

const CLAUDE_LOG_MODEL = "claude-3-5-sonnet";

/**
 * Running per-slot count of "this slot could not serve the request".
 *
 * Persistent slot failures (an empty credit balance, a revoked key) repeat on
 * every single request. Logging the full error each time buries the one fact
 * that matters — that a slot has been down for N calls — under a wall of
 * identical stack traces. One line with a running count makes it obvious at a
 * glance in the workflow log.
 */
const slotUnavailableCounts = new Map<ProviderId, number>();

/** Read the running counts (for health reporting and tests). */
export function getSlotUnavailableCounts(): Record<string, number> {
  return Object.fromEntries(slotUnavailableCounts);
}

/** One-line, stack-free reason string for a provider error. */
export function shortErrorReason(err: any): string {
  return String(err?.error?.message ?? err?.message ?? "unknown error")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

function noteSlotUnavailable(task: Task, slot: ProviderId, err: any): void {
  const n = (slotUnavailableCounts.get(slot) ?? 0) + 1;
  slotUnavailableCounts.set(slot, n);
  console.warn(`[groq] slot=${slot} unavailable (x${n}) task=${task}: ${shortErrorReason(err)}`);
}

/**
 * True for Groq's own strict JSON-mode validator rejecting the model's
 * output as malformed (`code: "json_validate_failed"`, HTTP 400) — NOT a
 * capacity problem, so isCapacityError() correctly ignores it. Observed as
 * an occasional (not systemic) failure with the gpt-oss-* model family on
 * requests asking for larger nested-array JSON (e.g. ontology extraction) —
 * regenerating the same request typically succeeds, since it's the model
 * mis-placing a brace/quote on one sampling pass rather than being unable to
 * produce the schema at all.
 */
function isJsonFormatError(err: any): boolean {
  const code = err?.code ?? err?.error?.code;
  return code === "json_validate_failed";
}

/** Regenerate on Groq's own JSON-validity rejection before treating it as a
 * hard failure — see isJsonFormatError(). Not a fallback to a different
 * provider/model: same request, same slot, just asking the model to try
 * again, since the failure is a one-off formatting slip, not the model being
 * incapable of the schema. */
async function createWithJsonRetry(client: any, request: any, task: Task, slot: ProviderId): Promise<any> {
  const MAX_ATTEMPTS = 3;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return await client.chat.completions.create(request);
    } catch (err: any) {
      if (isJsonFormatError(err) && attempt < MAX_ATTEMPTS) {
        console.warn(`[groq] task=${task} slot=${slot} returned invalid JSON (attempt ${attempt}/${MAX_ATTEMPTS}) — regenerating`);
        continue;
      }
      throw err;
    }
  }
}

export interface CallGroqOptions {
  task: Task;
  system: string;
  user: string;
  extraMessages?: Array<{ role: "user" | "assistant"; content: string }>;
  jsonMode?: boolean;
  /** Override the task default only when a specific call genuinely needs more
   * headroom (e.g. OCR image analysis). Never omit both this and a task cap. */
  maxTokens?: number;
  temperature?: number;
  /** Optional out-param: set to whichever provider actually served this
   * request, so a caller processing a whole report can record it for
   * observability (e.g. on the health_reports row). Mutated in place because
   * a single analysis makes several calls and only the caller knows which
   * one it cares about recording. */
  providerRef?: { provider?: ProviderId };
}

/**
 * The single Groq entry point. Keep the `system` prompt byte-identical between
 * calls (module-level constants, no interpolation) so Groq's prompt cache can
 * reuse the static prefix — put everything variable in `user`.
 */
export async function callGroq(opts: CallGroqOptions): Promise<string> {
  const { task, system, user, extraMessages = [], jsonMode = true } = opts;
  const spec = TASKS[task];

  // Enforcement: a Tier-0 task must be computed in code, not sent to a model.
  // Failing loudly in development prevents it silently costing tokens later.
  if (spec.tier === 0 || spec.model === null) {
    throw new Error(
      `Task "${task}" is Tier 0 and must be computed in code, not sent to a model.`,
    );
  }

  // Visible-output budget — identical regardless of which slot in the chain
  // ultimately serves the request. Actual max_tokens sent per-slot below adds
  // that slot's own reasoning headroom on top (see REASONING_HEADROOM).
  const visibleMaxTokens = opts.maxTokens ?? spec.maxTokens;
  // Tier 1 only rephrases established facts, so it runs cooler for consistency;
  // reasoning/deep tiers keep the higher default.
  const temperature = opts.temperature ?? (spec.tier === 1 ? 0.3 : 0.7);

  // Provider chain: driven entirely by TIER_CHAINS[spec.tier] above — that map
  // is the only place routing order is decided. Any slot already in its
  // post-capacity cooldown is skipped outright rather than paying its timeout
  // again. A NON-capacity error (bad request, malformed prompt, auth failure)
  // is rethrown immediately — it means the request itself is wrong, and every
  // slot would fail the same way, so falling through would just add latency
  // and hide the real bug.
  const chain = TIER_CHAINS[spec.tier as 1 | 2 | 3 | 4];
  let completion: any;
  let usedProvider: ProviderId | undefined;
  let usedModel: string | undefined;
  let lastErr: any;

  for (const slot of chain) {
    if (isOpen(slot)) continue;

    try {
      if (slot === "claude") {
        const claudeText = await callClaude({
          system,
          user,
          extraMessages,
          maxTokens: visibleMaxTokens + REASONING_HEADROOM[spec.reasoning],
          temperature,
          jsonMode,
        });
        if (claudeText === null) continue; // ANTHROPIC_API_KEY not configured — try nothing further, no error
        completion = { choices: [{ message: { content: claudeText } }], usage: undefined };
        usedProvider = "claude";
        usedModel = CLAUDE_LOG_MODEL;
        reset("claude");
      } else {
        const client = slot.startsWith("groqA") ? await getClient() : await getBackupClient();
        if (!client) continue; // secondary key not configured
        // The model — and therefore the literal reasoning_effort value and
        // headroom — is resolved per-slot, not once for the whole task: a
        // reasoning-tier task that escalates from the mid slot to a clinical
        // slot mid-chain runs on a different physical model for that retry.
        const slotModel = SLOT_MODEL[slot];
        const request = {
          model: slotModel,
          max_tokens: visibleMaxTokens + REASONING_HEADROOM[spec.reasoning],
          temperature,
          reasoning_effort: reasoningEffortFor(slotModel, spec.reasoning),
          ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
          messages: [
            { role: "system", content: system },
            ...extraMessages,
            { role: "user", content: user },
          ],
        } as any;
        if (slot !== chain[0]) {
          console.log(`[groq] task=${task} previous slot unavailable/at capacity — retrying on ${slot}`);
        }
        completion = await createWithJsonRetry(client, request, task, slot);
        usedProvider = slot;
        usedModel = slotModel;
        reset(slot);
      }
      break;
    } catch (err: any) {
      if (!isCapacityError(err)) throw err;
      // An exhausted credit balance doesn't clear on its own, so hold the
      // breaker open far longer than a rate-limit cooldown.
      trip(slot, isBudgetExhaustedError(err) ? BUDGET_COOLDOWN_MS : undefined);
      noteSlotUnavailable(task, slot, err);
      lastErr = err;
    }
  }

  if (!completion) {
    throw new Error(
      `All slots unavailable for task "${task}": ${lastErr?.message ?? "unknown error"}`,
    );
  }

  if (opts.providerRef) opts.providerRef.provider = usedProvider;

  const u = completion.usage;
  const cached = (u as any)?.prompt_tokens_details?.cached_tokens ?? 0;
  console.log(
    `[groq] task=${task} tier=${spec.tier} reasoning=${spec.reasoning} model=${usedModel ?? "unknown"} in=${u?.prompt_tokens ?? "?"} ` +
    `cached=${cached} out=${u?.completion_tokens ?? "?"} provider=${usedProvider}`,
  );

  return completion.choices[0]?.message?.content?.trim() ?? "";
}
