// Pay-per-use credits — client wallet hook (CREDIT-SYSTEM-IMPLEMENTATION).
// Talks to /api/credits/*. Checkout runs through the DEMO payment gateway
// (server/credits/demoPayments.ts) until a real provider is chosen — no card
// details are ever collected here.
import { useState, useEffect, useCallback } from 'react';

export interface CreditPack {
  credits: number;
  priceRupees: number;
  label: string;
}

export function useCredits() {
  const [balance, setBalance] = useState<number | null>(null);
  const [packs, setPacks] = useState<Record<string, CreditPack>>({});

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/credits/balance');
      if (!res.ok) return;
      const data = await res.json();
      setBalance(data.balance);
    } catch {
      // Balance stays stale rather than throwing — the badge just shows the
      // last known value until the next successful refresh.
    }
  }, []);

  useEffect(() => {
    refresh();
    fetch('/api/credits/packs')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => data && setPacks(data.packs))
      .catch(() => {});
  }, [refresh]);

  // Returns `null` on failure so callers can tell "price unknown" apart from
  // a real zero-cost quote — treating a failed fetch as free would let a
  // start gate render as if the action costs nothing. For variable-cost
  // actions (e.g. the simulation run) the server also returns a `quoteId`
  // pinning this exact `cost`; pass it back to `spend()` unchanged so the
  // amount debited can never drift from the amount the patient was shown.
  async function estimate(
    actionType: string,
    config?: { rounds: number; channels: number },
  ): Promise<{ cost: number; quoteId?: string } | null> {
    const params = new URLSearchParams({ actionType });
    if (config) {
      params.set('rounds', String(config.rounds));
      params.set('channels', String(config.channels));
    }
    try {
      const res = await fetch(`/api/credits/estimate?${params.toString()}`);
      if (!res.ok) return null;
      const { cost, quoteId } = await res.json();
      return { cost, quoteId };
    } catch {
      return null;
    }
  }

  // DEMO CHECKOUT — creates a placeholder order, then immediately "confirms"
  // it server-side. Swap the body of this function for a real provider's
  // checkout flow (Razorpay/Stripe/Whop) once one is chosen; the rest of the
  // app only depends on this promise resolving/rejecting.
  async function buyPack(packId: string): Promise<{ balance: number }> {
    const orderRes = await fetch('/api/credits/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packId }),
    });
    if (!orderRes.ok) throw new Error((await orderRes.json().catch(() => ({}))).error || 'Could not start checkout');
    const order = await orderRes.json();

    // Simulated processing delay so the "demo" nature reads as an actual
    // checkout step, not an instant no-op.
    await new Promise((r) => setTimeout(r, 900));

    const confirmRes = await fetch('/api/credits/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: order.orderId }),
    });
    if (!confirmRes.ok) throw new Error((await confirmRes.json().catch(() => ({}))).error || 'Payment could not be confirmed');
    const result = await confirmRes.json();
    await refresh();
    return { balance: result.balance };
  }

  // Discriminated on `status` (rather than an `ok` boolean plus an optional
  // flag) so callers get exhaustive, mistake-proof narrowing instead of
  // having to remember to check `staleQuote` before trusting `required`.
  async function spend(
    actionType: string,
    referenceId: string,
    config?: { rounds: number; channels: number },
    quoteId?: string,
  ): Promise<
    | { status: 'ok'; balance: number; cost: number }
    | { status: 'insufficient'; balance: number; required: number }
    | { status: 'stale_quote'; cost: number }
    | { status: 'error'; message: string }
  > {
    let res: Response;
    let body: any;
    try {
      res = await fetch('/api/credits/spend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actionType, referenceId, ...config, quoteId }),
      });
      body = await res.json().catch(() => ({}));
    } catch {
      return { status: 'error', message: 'Could not reach the server to charge for this action.' };
    }
    if (res.status === 402) return { status: 'insufficient', balance: body.balance, required: body.required };
    // The quote expired, was already used, or the live price moved since it
    // was issued — nothing was charged. Caller must re-quote and get the
    // patient to confirm the new number before trying again.
    if (res.status === 409) return { status: 'stale_quote', cost: body.cost };
    // Only a genuine 2xx with a real balance/cost counts as a completed
    // spend — a paid action must never proceed on a 400/500/anything-else
    // response, since that would mean the credits were never actually
    // deducted (or the response can't be trusted either way).
    if (!res.ok || typeof body.balance !== 'number' || typeof body.cost !== 'number') {
      return { status: 'error', message: body?.error || 'Could not charge for this action. Please try again.' };
    }
    await refresh();
    return { status: 'ok', balance: body.balance, cost: body.cost };
  }

  return { balance, packs, refresh, estimate, buyPack, spend };
}
