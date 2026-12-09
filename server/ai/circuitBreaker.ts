/**
 * Capacity-error circuit breaker for AI providers.
 *
 * Purpose: when a provider is out of capacity (rate-limited, over quota,
 * overloaded) we should stop hammering it for a short cooldown and move on
 * to the next provider in the chain immediately, rather than paying its
 * timeout/retry cost on every single request until it recovers.
 *
 * State is in-memory and per-process on purpose — this app runs on a small
 * number of instances (Autoscale), and re-learning "provider X is down" costs
 * one failed call per instance, which is cheap. A shared store (Redis) would
 * add an operational dependency for no real benefit at this scale.
 */

/**
 * Seven slots: two Groq accounts each serving THREE separate per-model
 * budgets (light/20B, mid/27B, clinical/120B — Groq quotas are tracked per
 * model, not per key, so a clinical-model quota trip must never cool down
 * that same key's light- or mid-model calls), plus Claude as the shared
 * final fallback.
 *
 * The mid slot (`qwen/qwen3.6-27b`) exists for tasks that need genuine
 * reasoning about a single fact but not the full clinical-extraction
 * capability of the 120B model — see `reasoning` on `TaskSpec` in model.ts.
 * It carries a much tighter per-minute output-token cap than the other two
 * models on this account tier, so it trips into cooldown far more often —
 * that's expected and is exactly what the chain's clinical fallback is for.
 */
export type ProviderId =
  | "groqA_light" | "groqB_light"
  | "groqA_mid" | "groqB_mid"
  | "groqA_clinical" | "groqB_clinical"
  | "claude";

const COOLDOWN_MS = 60_000;

/**
 * Cooldown for a slot that is out of *budget* rather than momentarily out of
 * capacity. A rate limit clears by itself in seconds; an empty credit balance
 * only clears when a human tops the account up, so retrying it once a minute
 * for every report just adds latency and log noise.
 */
export const BUDGET_COOLDOWN_MS = 15 * 60_000;

const openUntil = new Map<ProviderId, number>();

/** True while a provider is in its post-capacity-error cooldown window. */
export function isOpen(provider: ProviderId): boolean {
  const until = openUntil.get(provider);
  return typeof until === "number" && until > Date.now();
}

/** Record a capacity failure and open the breaker for `cooldownMs`. */
export function trip(provider: ProviderId, cooldownMs = COOLDOWN_MS): void {
  openUntil.set(provider, Date.now() + cooldownMs);
}

/** Clear a breaker — call on any success so a recovered provider is used again immediately. */
export function reset(provider: ProviderId): void {
  openUntil.delete(provider);
}

/**
 * True when a provider has no *budget* left — an exhausted credit balance or
 * a billing-disabled account, as opposed to a momentary rate limit.
 *
 * This needs its own test because providers don't report it as a 429:
 * Anthropic returns HTTP 400 `invalid_request_error` with "Your credit balance
 * is too low to access the Anthropic API", which otherwise looks exactly like
 * a malformed request and would be rethrown instead of falling through to the
 * next slot in the chain. Operationally the slot is simply unusable, which is
 * the same thing a quota trip means — it just lasts much longer.
 */
export function isBudgetExhaustedError(err: any): boolean {
  const code = err?.code ?? err?.error?.code ?? err?.error?.type;
  if (code === "insufficient_quota") return true;
  const message: string = String(err?.error?.message ?? err?.message ?? "");
  return /credit balance is too low|insufficient[_ ]quota|out of credits?|billing|payment required/i.test(message);
}

/**
 * True only for errors that mean "this provider cannot serve this request
 * right now" — a rate limit, a daily/monthly quota, the provider signalling
 * overload, or an exhausted credit balance. False for anything else (bad
 * request, invalid schema, auth failure, malformed prompt) — those must
 * surface immediately and must never trigger a fallback to the next provider,
 * since a different provider would fail the same way.
 */
export function isCapacityError(err: any): boolean {
  const status = err?.status ?? err?.response?.status;
  const message: string = String(err?.error?.message ?? err?.message ?? "");
  if (status === 429) return true;
  // Anthropic uses 529 for "overloaded_error".
  if (status === 529) return true;
  if (isBudgetExhaustedError(err)) return true;
  return /rate.?limit|tokens per (day|minute)|TPD|TPM|quota exceeded|overloaded|capacity/i.test(message);
}
