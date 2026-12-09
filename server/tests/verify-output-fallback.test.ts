/**
 * Tier-3 (verify_output) availability.
 *
 * The Anthropic key ran out of credit and every critical-finding verification
 * pass died on it: the provider reports an empty balance as HTTP 400
 * `invalid_request_error`, which the circuit breaker read as "malformed
 * request — rethrow", and the Tier-3 chain had no slot after Claude. So the
 * safety re-read silently never ran, once per report, behind a repeated stack
 * trace.
 *
 * These lock the two halves of the fix: the credit error is recognised as
 * "this slot is unusable" (so the chain falls through instead of throwing),
 * and Tier 3 degrades to a Groq slot rather than skipping verification.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

process.env.GROQ_API_KEY = "test-primary-key";
process.env.GROQ_API_KEY_2 = "test-secondary-key";
process.env.ANTHROPIC_API_KEY = "test-anthropic-key";

/** The exact shape of the Anthropic out-of-credit rejection seen in the logs. */
function creditBalanceError(): any {
  const err: any = new Error(
    "400 {\"type\":\"error\",\"error\":{\"type\":\"invalid_request_error\",\"message\":\"Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.\"}}",
  );
  err.status = 400;
  err.error = {
    type: "invalid_request_error",
    message: "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.",
  };
  return err;
}

// Which Groq key each constructed client was built with, so a test can tell
// the primary account (groqA_*) from the secondary one (groqB_*).
const createCalls: string[] = [];
const chatCreate = vi.fn(async (_req?: any) => ({
  choices: [{ message: { content: JSON.stringify({ consistent: true, issues: [] }) } }],
  usage: { prompt_tokens: 10, completion_tokens: 5 },
}));

vi.mock("openai", () => ({
  default: class {
    chat: any;
    constructor(opts: { apiKey: string }) {
      createCalls.push(opts.apiKey);
      this.chat = {
        completions: {
          create: (req: any) => chatCreate(req),
        },
      };
    }
  },
}));

const callClaude = vi.fn();
vi.mock("../ai/providers.js", () => ({
  callClaude: (opts: any) => callClaude(opts),
}));

const { callGroq, getSlotUnavailableCounts } = await import("../ai/model.js");
const { isBudgetExhaustedError, isCapacityError, reset } = await import("../ai/circuitBreaker.js");

const VERIFY_CALL = {
  task: "verify_output" as const,
  system: "check this",
  user: JSON.stringify({ sourceValues: [], generatedAnalysis: [] }),
  temperature: 0,
};

describe("out-of-credit error classification", () => {
  it("treats an exhausted credit balance as a budget (not a bad-request) failure", () => {
    expect(isBudgetExhaustedError(creditBalanceError())).toBe(true);
    // Must also read as a capacity-class error, or callGroq rethrows instead
    // of trying the next slot in the chain.
    expect(isCapacityError(creditBalanceError())).toBe(true);
  });

  it("still rethrows genuinely malformed requests instead of falling through", () => {
    const badRequest: any = new Error("400 messages: text content blocks must be non-empty");
    badRequest.status = 400;
    expect(isBudgetExhaustedError(badRequest)).toBe(false);
    expect(isCapacityError(badRequest)).toBe(false);
  });
});

describe("verify_output provider chain", () => {
  beforeEach(() => {
    createCalls.length = 0;
    chatCreate.mockClear();
    callClaude.mockReset();
    for (const slot of ["groqA_light", "groqB_light", "groqA_clinical", "groqB_clinical", "claude"] as const) {
      reset(slot);
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uses Claude — the independent second opinion — when it is available", async () => {
    callClaude.mockResolvedValue(JSON.stringify({ consistent: true, issues: [] }));
    const providerRef: { provider?: string } = {};

    const out = await callGroq({ ...VERIFY_CALL, providerRef: providerRef as any });

    expect(JSON.parse(out).consistent).toBe(true);
    expect(providerRef.provider).toBe("claude");
    expect(chatCreate).not.toHaveBeenCalled();
  });

  it("still verifies via a Groq slot when Claude is out of credit", async () => {
    callClaude.mockRejectedValue(creditBalanceError());
    const providerRef: { provider?: string } = {};

    const out = await callGroq({ ...VERIFY_CALL, providerRef: providerRef as any });

    expect(JSON.parse(out).consistent).toBe(true);
    // The secondary Groq account is preferred: Tier 2 starts at groqA_clinical,
    // so groqB is the slot least likely to have written the answer being checked.
    expect(providerRef.provider).toBe("groqB_clinical");
    expect(createCalls).toContain("test-secondary-key");
    expect(getSlotUnavailableCounts().claude).toBeGreaterThan(0);
  });

  it("still verifies via a Groq slot when ANTHROPIC_API_KEY isn't configured at all", async () => {
    callClaude.mockResolvedValue(null); // providers.ts returns null with no key
    const providerRef: { provider?: string } = {};

    const out = await callGroq({ ...VERIFY_CALL, providerRef: providerRef as any });

    expect(JSON.parse(out).consistent).toBe(true);
    expect(providerRef.provider).toBe("groqB_clinical");
  });

  it("falls back to the primary Groq account when the secondary is also unavailable", async () => {
    callClaude.mockRejectedValue(creditBalanceError());
    const rateLimited: any = new Error("rate limit reached for model");
    rateLimited.status = 429;
    chatCreate
      .mockRejectedValueOnce(rateLimited)
      .mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify({ consistent: false, issues: ["value misstated"] }) } }],
        usage: undefined,
      } as any);
    const providerRef: { provider?: string } = {};

    const out = await callGroq({ ...VERIFY_CALL, providerRef: providerRef as any });

    expect(JSON.parse(out).consistent).toBe(false);
    expect(providerRef.provider).toBe("groqA_clinical");
  });
});
