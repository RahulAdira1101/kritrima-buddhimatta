// Pay-per-use credits — server-issued price quotes (CREDIT-SYSTEM-IMPLEMENTATION).
//
// The disease simulation's cost depends on `rounds`, which the client knows
// up front, so /credits/estimate and /credits/spend can compute the same
// number independently today. But that's an accident of the current pricing
// formula, not a guarantee — nothing stops a future change (e.g. pricing
// that depends on something only known once the run starts) from making the
// two calls disagree, silently charging a patient more than the price they
// saw and agreed to on the start gate.
//
// A quote closes that gap structurally instead of by convention: /estimate
// mints one (cost pinned, short-lived, single-use, bound to the user and
// action), and /spend must present it and is charged exactly the quoted
// amount — never a freshly recomputed one. If the quote is missing, expired,
// already used, or the live price no longer matches what was quoted, /spend
// refuses so the client can re-quote and get the patient's consent to the
// new number instead of debiting silently.
import { randomUUID } from "node:crypto";

interface Quote {
  userId: number;
  actionType: string;
  cost: number;
  expiresAt: number;
}

const QUOTE_TTL_MS = 5 * 60 * 1000; // 5 minutes — long enough to read the gate and click Start.
const quotes = new Map<string, Quote>();

function sweepExpired() {
  const now = Date.now();
  for (const [id, q] of quotes) {
    if (q.expiresAt <= now) quotes.delete(id);
  }
}

export function issueQuote(userId: number, actionType: string, cost: number): { quoteId: string; expiresAt: number } {
  sweepExpired();
  const quoteId = randomUUID();
  const expiresAt = Date.now() + QUOTE_TTL_MS;
  quotes.set(quoteId, { userId, actionType, cost, expiresAt });
  return { quoteId, expiresAt };
}

/** Single-use: a valid redemption removes the quote so it can't be replayed
 * to spend twice at an old price. Returns null for any reason the quote
 * can't be honored (missing, expired, wrong user/action, or amount no
 * longer matches the live price) — callers must treat null as "get a fresh
 * quote and re-confirm with the user", not "charge anyway". */
export function redeemQuote(quoteId: string, userId: number, actionType: string, liveCost: number): number | null {
  sweepExpired();
  const q = quotes.get(quoteId);
  if (!q) return null;
  quotes.delete(quoteId); // single-use regardless of outcome below
  if (q.userId !== userId || q.actionType !== actionType) return null;
  if (q.expiresAt <= Date.now()) return null;
  if (q.cost !== liveCost) return null; // pricing changed underneath the quote
  return q.cost;
}
