// Pay-per-use credits — wallet operations (CREDIT-SYSTEM-IMPLEMENTATION).
// The only rule that matters here: `spendCredits` is a single atomic
// UPDATE ... WHERE balance >= $amount. A separate SELECT-then-UPDATE would
// let two concurrent requests both read a sufficient balance and both spend,
// overdrawing the wallet — the single conditional UPDATE closes that race.
import { sql, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../db.js";
import { creditWallets, creditTransactions } from "../../shared/schema.js";
import { SIGNUP_BONUS_CREDITS } from "./pricing.js";
import { CREDITS_ENABLED } from "./featureFlags.js";

// The `id` column's "gen_random_uuid()" default is a literal Drizzle string,
// not a DB-side function call — every insert that omits `id` would otherwise
// collide on that same literal string. Generate the id in code instead,
// matching the pattern already used everywhere else in this codebase
// (see server/storage.ts).

export async function getBalance(userId: number): Promise<number> {
  const [row] = await db.select().from(creditWallets).where(eq(creditWallets.user_id, userId)).limit(1);
  return row ? Number(row.balance) : 0;
}

/** Idempotent: creates the wallet (seeded with the signup bonus) and records
 * the bonus transaction the first time it's called for a user; a no-op on
 * every later call. Safe to call defensively at the top of every credits
 * route rather than relying on a single signup hook being hit for every
 * account-creation path in the app. */
export async function ensureWallet(userId: number): Promise<void> {
  const inserted = await db
    .insert(creditWallets)
    .values({ user_id: userId, balance: String(SIGNUP_BONUS_CREDITS) })
    .onConflictDoNothing({ target: creditWallets.user_id })
    .returning({ user_id: creditWallets.user_id });

  if (inserted.length > 0) {
    await db.insert(creditTransactions).values({
      id: randomUUID(),
      user_id: userId,
      kind: "signup_bonus",
      amount: String(SIGNUP_BONUS_CREDITS),
      action_type: null,
      reference_id: null,
    });
  }
}

export async function spendCredits(
  userId: number,
  amount: number,
  actionType: string,
  referenceId: string,
): Promise<{ ok: boolean; balance: number }> {
  // Credits are hidden for now (see featureFlags.ts) — every paid action
  // must stay free and unblocked, with no wallet row touched, until this is
  // flipped back on.
  if (!CREDITS_ENABLED) return { ok: true, balance: 0 };

  await ensureWallet(userId);

  const rows = await db
    .update(creditWallets)
    .set({ balance: sql`${creditWallets.balance} - ${amount}`, updated_at: sql`now()` })
    .where(sql`${creditWallets.user_id} = ${userId} AND ${creditWallets.balance} >= ${amount}`)
    .returning({ balance: creditWallets.balance });

  if (rows.length === 0) {
    return { ok: false, balance: await getBalance(userId) };
  }

  await db.insert(creditTransactions).values({
    id: randomUUID(),
    user_id: userId,
    kind: "spend",
    amount: String(-amount),
    action_type: actionType,
    reference_id: referenceId,
  });

  return { ok: true, balance: Number(rows[0].balance) };
}

type DbOrTx = typeof db;

/** `client` lets callers (e.g. confirmOrder) fold this into a larger
 * transaction that also flips the order status, so a crash between the
 * credit and the status update can't leave an order re-payable on retry.
 * Defaults to the plain `db` for standalone callers. */
export async function creditWallet(
  userId: number,
  amount: number,
  kind: "purchase" | "refund",
  referenceId: string,
  client: DbOrTx = db,
  actionType: string | null = null,
): Promise<number> {
  await ensureWallet(userId);

  const [row] = await client
    .update(creditWallets)
    .set({ balance: sql`${creditWallets.balance} + ${amount}`, updated_at: sql`now()` })
    .where(eq(creditWallets.user_id, userId))
    .returning({ balance: creditWallets.balance });

  await client.insert(creditTransactions).values({
    id: randomUUID(),
    user_id: userId,
    kind,
    amount: String(amount),
    // A "refund" row MUST carry the same action_type as the spend it's
    // reversing (e.g. "extra_report") — verifyOrChargeExtraReport in
    // server/routes.ts looks up transactions by (reference_id, user_id,
    // action_type) to decide whether a reportId's charge is still valid, so
    // a refund stored with a null action_type would be invisible to that
    // check and let a refunded reportId keep being accepted as payment.
    action_type: actionType,
    reference_id: referenceId,
  });

  return Number(row.balance);
}
