// ── DEMO PAYMENT GATEWAY — placeholder, no real money moves ──────────────────
// The payment provider (Razorpay vs Stripe vs Whop) hasn't been decided yet.
// This module stands in for it so the rest of the credit system (wallet,
// pricing, spend gating, locked content) can be built and used end-to-end
// today. It simulates a checkout: `createOrder` opens a pending order,
// `confirmOrder` "captures" it and credits the wallet — no card details, no
// signature, no webhook, because there is no real gateway behind it yet.
//
// To swap in a real provider later: replace the body of `createOrder` with an
// actual order-create call (e.g. Razorpay `orders.create` / Stripe
// PaymentIntent) and replace `confirmOrder`'s unconditional capture with real
// signature verification (or a webhook handler) before crediting the wallet.
// Nothing else — wallet.ts, pricing.ts, the routes' request/response shapes —
// needs to change.
import { eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../db.js";
import { paymentOrders } from "../../shared/schema.js";
import { CREDIT_PACKS } from "./pricing.js";
import { creditWallet } from "./wallet.js";

export interface DemoOrder {
  orderId: string;
  provider: "demo";
  amountPaise: number;
  packId: string;
  credits: number;
}

export async function createOrder(userId: number, packId: string): Promise<DemoOrder> {
  const pack = CREDIT_PACKS[packId];
  if (!pack) throw new Error("Invalid pack");

  const amountPaise = Math.round(pack.priceRupees * 100);
  const providerOrderId = `demo_${randomUUID()}`;

  // paymentOrders.id's DB-level default is the literal string
  // "gen_random_uuid()" (not wrapped in sql``, so Postgres stores it as text
  // instead of invoking the function) — every row needs its own id here.
  await db.insert(paymentOrders).values({
    id: randomUUID(),
    user_id: userId,
    provider: "demo",
    provider_order_id: providerOrderId,
    pack_id: packId,
    credits: String(pack.credits),
    amount_paise: amountPaise,
    status: "created",
  });

  return { orderId: providerOrderId, provider: "demo", amountPaise, packId, credits: pack.credits };
}

/** Simulates a successful capture. In a real integration this would run only
 * after verifying a payment-gateway signature (or from a webhook) — there is
 * nothing to verify here since no real charge occurs, but the shape mirrors
 * what a real `verifyAndCapture` would return so the route below doesn't need
 * to change when a real provider is wired in. */
export async function confirmOrder(userId: number, orderId: string): Promise<{ ok: boolean; balance?: number; error?: string }> {
  const [order] = await db.select().from(paymentOrders).where(eq(paymentOrders.provider_order_id, orderId)).limit(1);
  if (!order) return { ok: false, error: "Order not found" };
  if (order.user_id !== userId) return { ok: false, error: "Order does not belong to this account" };
  if (order.status !== "created") return { ok: false, error: "Order already processed" };

  // Two concurrent confirms for the same order must not both credit the
  // wallet. Reading status above and crediting afterward is not enough —
  // both requests could pass that read before either writes. Instead, claim
  // the order with a single conditional UPDATE (status = 'created' -> 'paid')
  // inside the transaction and only credit if THIS transaction's UPDATE
  // actually matched a row; a second concurrent transaction's UPDATE will
  // match zero rows (the first already flipped the status) and bail out
  // without crediting anything.
  return db.transaction(async (tx) => {
    const claimed = await tx
      .update(paymentOrders)
      .set({ status: "paid" })
      .where(
        sql`${paymentOrders.provider_order_id} = ${orderId} AND ${paymentOrders.user_id} = ${userId} AND ${paymentOrders.status} = 'created'`,
      )
      .returning({ credits: paymentOrders.credits });

    if (claimed.length === 0) {
      return { ok: false, error: "Order already processed" };
    }

    const balance = await creditWallet(userId, Number(claimed[0].credits), "purchase", orderId, tx);
    return { ok: true, balance };
  });
}
