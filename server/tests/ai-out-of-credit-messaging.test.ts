/**
 * Regression coverage for the "out of AI credit" user messaging gap: an
 * exhausted provider credit balance (Anthropic's "credit balance is too
 * low", OpenAI/Groq's insufficient_quota, or a billing-disabled account)
 * doesn't contain the words "rate limit" or "429", so it used to fall
 * through friendlyAiError()'s pattern matching straight to the generic
 * `fallback` string — a patient calling /api/analyze, /api/simulate/graph,
 * /api/simulate/ontology, or /api/simulate/report during a real provider
 * outage saw "Failed to analyze report" with no indication the failure was
 * about AI availability at all, and the signup/queue-pending retry path
 * didn't recognize it as transient either.
 */
import { describe, it, expect } from "vitest";
import { friendlyAiError, isTransientAiError, isOutOfCreditError } from "../routes.js";

const OUT_OF_CREDIT_MESSAGES = [
  "All slots unavailable for task \"report_analysis\": Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.",
  "All slots unavailable for task \"verify_output\": 429 insufficient_quota: You exceeded your current quota",
  "All slots unavailable for task \"diet_chart\": billing account disabled",
  "out of credits for this API key",
];

describe("out-of-credit AI errors surface a clear message to the user", () => {
  it.each(OUT_OF_CREDIT_MESSAGES)("isOutOfCreditError() recognizes: %s", (message) => {
    expect(isOutOfCreditError(new Error(message))).toBe(true);
  });

  it.each(OUT_OF_CREDIT_MESSAGES)("friendlyAiError() names AI unavailability, not the generic fallback: %s", (message) => {
    const friendly = friendlyAiError(new Error(message), "Failed to analyze report");
    expect(friendly).not.toBe("Failed to analyze report");
    expect(friendly.toLowerCase()).toContain("ai service");
    expect(friendly.toLowerCase()).toMatch(/credit|unavailable/);
  });

  it.each(OUT_OF_CREDIT_MESSAGES)("isTransientAiError() treats it as transient so it queues for retry: %s", (message) => {
    expect(isTransientAiError(new Error(message))).toBe(true);
  });

  it("does not misclassify an unrelated request error as out-of-credit", () => {
    const err = new Error("Invalid file format: only PDF and image uploads are supported");
    expect(isOutOfCreditError(err)).toBe(false);
    expect(friendlyAiError(err, "Failed to analyze report")).toBe("Failed to analyze report");
    expect(isTransientAiError(err)).toBe(false);
  });

  it("still gives the existing high-demand wording for a plain rate limit (not credit-related)", () => {
    const err = new Error("429 rate limit exceeded, please retry later");
    const friendly = friendlyAiError(err, "Failed to analyze report");
    expect(friendly).toBe("Our AI service is experiencing high demand right now. Please try again in a few minutes.");
  });
});
