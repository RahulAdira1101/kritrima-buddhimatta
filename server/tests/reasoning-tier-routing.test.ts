/**
 * Reasoning-lane routing (Tier 2 / plain_explanation) and the deep-reasoning
 * simulation tasks (Tier 3 / simulation_round, sim_report).
 *
 * Locks the classification behind these three orchestration guarantees:
 *  - "what is this and why did it happen" (plain_explanation) runs on the
 *    dedicated mid model with moderate reasoning, and escalates to the
 *    clinical (120B) model — never down to the light model — once the mid
 *    slots are exhausted.
 *  - simulation tasks request the deepest reasoning effort available on
 *    whichever model actually serves them.
 *  - raising reasoning effort always reserves extra completion-token
 *    headroom on top of the task's visible-output maxTokens, so a model
 *    "thinking" longer cannot silently truncate the visible JSON.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

process.env.GROQ_API_KEY = "test-primary-key";
process.env.GROQ_API_KEY_2 = "test-secondary-key";
process.env.ANTHROPIC_API_KEY = "test-anthropic-key";

function rateLimited(model: string): any {
  const err: any = new Error(`Rate limit reached for model \`${model}\` on output tokens per minute (OTPM)`);
  err.status = 429;
  return err;
}

const chatCreate = vi.fn(async (req: any) => ({
  choices: [{ message: { content: JSON.stringify({ ok: true, model: req.model }) } }],
  usage: { prompt_tokens: 10, completion_tokens: 5 },
}));

vi.mock("openai", () => ({
  default: class {
    chat: any;
    constructor(_opts: { apiKey: string }) {
      this.chat = { completions: { create: (req: any) => chatCreate(req) } };
    }
  },
}));

vi.mock("../ai/providers.js", () => ({
  callClaude: vi.fn(async () => null),
}));

const { callGroq, TASKS } = await import("../ai/model.js");
const { reset } = await import("../ai/circuitBreaker.js");

const ALL_SLOTS = [
  "groqA_light", "groqB_light",
  "groqA_mid", "groqB_mid",
  "groqA_clinical", "groqB_clinical",
  "claude",
] as const;

describe("reasoning-lane classification", () => {
  beforeEach(() => {
    chatCreate.mockClear();
    for (const slot of ALL_SLOTS) reset(slot);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("declares an explicit reasoning level for every task (no silent default)", () => {
    for (const [task, spec] of Object.entries(TASKS)) {
      expect(["minimal", "moderate", "deep"]).toContain(spec.reasoning);
    }
  });

  it("routes plain_explanation to the mid model with moderate reasoning", async () => {
    const providerRef: { provider?: string } = {};
    await callGroq({
      task: "plain_explanation",
      system: "explain",
      user: "elevated ALP",
      providerRef: providerRef as any,
    });

    expect(providerRef.provider).toBe("groqA_mid");
    const req = chatCreate.mock.calls[0][0];
    expect(req.model).toBe("qwen/qwen3.6-27b");
    expect(req.reasoning_effort).toBe("default");
    // visible maxTokens (400) + moderate headroom (900)
    expect(req.max_tokens).toBe(1300);
  });

  it("escalates plain_explanation to the clinical (heavy) model, never the light model, once both mid slots are exhausted", async () => {
    chatCreate
      .mockRejectedValueOnce(rateLimited("qwen/qwen3.6-27b"))
      .mockRejectedValueOnce(rateLimited("qwen/qwen3.6-27b"))
      .mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify({ ok: true }) } }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      });
    const providerRef: { provider?: string } = {};

    await callGroq({
      task: "plain_explanation",
      system: "explain",
      user: "elevated ALP",
      providerRef: providerRef as any,
    });

    expect(providerRef.provider).toBe("groqA_clinical");
    const escalatedReq = chatCreate.mock.calls[2][0];
    expect(escalatedReq.model).toBe("openai/gpt-oss-120b");
    // Still moderate reasoning on the escalated model, mapped to that
    // model's own effort scale.
    expect(escalatedReq.reasoning_effort).toBe("medium");
  });

  it("requests deep reasoning for simulation tasks with matching headroom", async () => {
    await callGroq({ task: "simulation_round", system: "sim", user: "round 3" });

    const req = chatCreate.mock.calls[0][0];
    expect(req.model).toBe("openai/gpt-oss-120b");
    expect(req.reasoning_effort).toBe("high");
    // visible maxTokens (1600) + deep headroom (1600)
    expect(req.max_tokens).toBe(3200);
  });

  it("keeps large-extraction tasks at minimal reasoning to protect their visible-JSON budget", async () => {
    for (const task of ["report_analysis", "diet_chart", "ontology", "graph"] as const) {
      chatCreate.mockClear();
      await callGroq({ task, system: "extract", user: "report text" });
      const req = chatCreate.mock.calls[0][0];
      expect(req.reasoning_effort).toBe("low");
      expect(req.max_tokens).toBe(TASKS[task].maxTokens); // no headroom added
    }
  });

  it("keeps light-tier tasks fast and minimal", async () => {
    await callGroq({ task: "normal_summary", system: "s", user: "u" });
    const req = chatCreate.mock.calls[0][0];
    expect(req.model).toBe("openai/gpt-oss-20b");
    expect(req.reasoning_effort).toBe("low");
    expect(req.max_tokens).toBe(350);
  });
});
