// Pay-per-use credits — pricing config (CREDIT-SYSTEM-IMPLEMENTATION).
// Every rupee amount here is a placeholder pending the real payment provider
// decision (Razorpay/Stripe/Whop) — tweak freely, nothing downstream depends
// on the exact numbers.

export const SIGNUP_BONUS_CREDITS = 1;

export interface CreditPack {
  credits: number;
  priceRupees: number;
  label: string;
}

export const CREDIT_PACKS: Record<string, CreditPack> = {
  starter: { credits: 1, priceRupees: 49, label: "Starter" },
  pack5: { credits: 5, priceRupees: 199, label: "5 Credits" }, // ~₹40/credit
  pack12: { credits: 12, priceRupees: 399, label: "12 Credits" }, // ~₹33/credit
};

interface SimulationConfig {
  rounds: number;
  channels: number;
}

const BASE_SIMULATION_ROUNDS = 10;
const EXTRA_ROUND_BATCH = 10;
const EXTRA_ROUND_COST = 0.5;

// NOTE: `config.channels` is intentionally NOT part of this formula. The
// start-gate estimate (client) is shown before the simulation has started,
// which is before the server has decided how many channels the run will
// use — so the client can only ever guess at that number. Cost is therefore
// defined to depend on `rounds` alone, which the client already knows for
// certain, so the gate's estimate is guaranteed to equal the real charge.
// If channel count ever needs to affect price, the gate can no longer show
// an exact number up front — switch its copy to "starting at" (already
// supported) rather than reintroducing a placeholder channel count here.
export function simulationCost(config: SimulationConfig): number {
  const extraBatches = Math.max(0, Math.ceil((config.rounds - BASE_SIMULATION_ROUNDS) / EXTRA_ROUND_BATCH));
  return 1 + extraBatches * EXTRA_ROUND_COST;
}

// Flat per-action costs for everything that isn't the simulation run itself.
export const ACTION_COST: Record<string, number> = {
  interrogate_chat: 0.5,
  extra_report: 1,
  unlock_insights: 0.5,
};

export const ACTION_LABELS: Record<string, string> = {
  simulation_run: "Run disease simulation",
  interrogate_chat: "Ask the simulation",
  extra_report: "Analyze another report",
  unlock_insights: "Unlock full insights for this report",
};

export function costForAction(actionType: string, config?: SimulationConfig): number {
  if (actionType === "simulation_run") {
    return simulationCost(config ?? { rounds: BASE_SIMULATION_ROUNDS, channels: 1 });
  }
  return ACTION_COST[actionType] ?? 0;
}
