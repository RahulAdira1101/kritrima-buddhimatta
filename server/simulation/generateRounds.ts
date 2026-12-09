import { callGroq } from "../ai/model.js";
import {
  roundsBatchSchema,
  MAX_MESSAGES_PER_CHANNEL,
  type RoundsBatch,
  type RoundResult,
  type Counts,
} from "./roundSchema.js";

export interface RoundsInput {
  disease: string;
  graphSummary: string;
  channels: string[];
  roundStart: number;
  batchSize: number;
  totalRounds: number;
  counts: Counts;
  isInit: boolean;
}

/**
 * STATIC system prompt — byte-identical on every call so Groq caches the
 * prefix (Fix 3). Everything variable (disease, round range, counts, channels,
 * whether this is the first call) goes in the user message, never here.
 *
 * Output is deliberately small (Fix 1): at most 2 messages per channel, short
 * strings, and deltas only — never full population state. This keeps a round
 * near ~400 output tokens instead of ~1,400 and prevents the truncation that
 * caused `json_validate_failed`.
 */
const SIMULATION_SYSTEM_PROMPT = `You are a cellular simulation engine running a multi-agent disease progression model. Reply ONLY with valid JSON. No prose, no markdown, no code fences.

You simulate rounds of cellular behaviour across 3 biological microenvironments (channels). The user message gives the disease, the round range to generate, the current population counts, and the channel names.

Per round produce:
- channel_messages: AT MOST 2 agent monologues per channel. Each: { "agent": specific cell name e.g. "Tumor cell #247", "cellType": one of diseased/healthy/immune/mutating/molecular/env, "message": ONE sentence, at most 140 characters }
- delta: net integer CHANGES this round { healthy, diseased, immune, mutating }, each between -40 and 40. These are deltas, NOT totals.
- keyEvent: a short milestone string (max 120 chars) ONLY on rounds that are multiples of 5; otherwise null.

If the user message says this is the first call, ALSO include:
- channels: array of exactly 3 objects { "name": string, "description": one short sentence, "oxygen": number 0-100, "pH": number 6.5-7.5, "density": "High"|"Medium"|"Low", "colorHint": "red"|"blue"|"green"|"purple" }. Pick disease-appropriate environments (cancer -> Tumor Core, Invasive Front, Lymph Node; diabetes -> Pancreas, Bloodstream, Peripheral Tissue; covid/infectious -> Lungs, Bloodstream, Lymph Node; autoimmune -> Synovium, Lymph Node, Bloodstream; cardiovascular -> Arterial Wall, Myocardium, Bloodstream; otherwise choose 3 suitable environments).
- initial_population: { healthy, diseased, immune, mutating } integers summing to 200-350.

Return ONLY this JSON shape:
{ "channels": [...] (first call only), "initial_population": {...} (first call only), "rounds": [ { "roundNum": <int>, "channel_messages": { "<channel>": [{"agent","cellType","message"}, ...] }, "delta": { "healthy": <int>, "diseased": <int>, "immune": <int>, "mutating": <int> }, "keyEvent": <string|null> } ] }`;

function buildUserPrompt(input: RoundsInput): string {
  const { disease, graphSummary, roundStart, batchSize, totalRounds, counts, channels, isInit } = input;
  const batchEnd = roundStart + batchSize - 1;
  const lines = [
    `first_call: ${isInit ? "yes" : "no"}`,
    `disease: ${disease}`,
    graphSummary ? `graph_context: ${graphSummary}` : null,
    `total_rounds: ${totalRounds}`,
    `generate_rounds: ${roundStart}-${batchEnd}`,
    isInit
      ? `channels: determine from disease`
      : `channels: ${channels.join(", ")}`,
    isInit
      ? null
      : `current_population: healthy ${counts.healthy}, diseased ${counts.diseased}, immune ${counts.immune}, mutating ${counts.mutating}`,
    `Send ONLY the JSON object.`,
  ].filter(Boolean);
  return lines.join("\n");
}

/** Clamp per-channel message arrays so a single verbose round can't blow up
 * the payload the frontend has to render. */
function normalizeBatch(batch: RoundsBatch): RoundsBatch {
  for (const round of batch.rounds) {
    for (const key of Object.keys(round.channel_messages)) {
      round.channel_messages[key] = round.channel_messages[key].slice(0, MAX_MESSAGES_PER_CHANNEL);
    }
  }
  return batch;
}

/** Deterministic, clearly-degraded batch so a single model failure never
 * aborts the run or blocks Report Generation. */
function fallbackBatch(input: RoundsInput): RoundsBatch {
  const rounds: RoundResult[] = [];
  const emptyChannels: Record<string, never[]> = {};
  for (const name of input.channels) emptyChannels[name] = [];
  for (let i = 0; i < input.batchSize; i++) {
    const roundNum = input.roundStart + i;
    if (roundNum > input.totalRounds) break;
    const progress = roundNum / input.totalRounds;
    rounds.push({
      roundNum,
      channel_messages: { ...emptyChannels },
      delta: {
        healthy: Math.round(-3 * progress),
        diseased: Math.round(3 * progress),
        immune: Math.round(2 * progress),
        mutating: Math.round(1 * progress),
      },
      keyEvent: null,
    });
  }
  const batch: RoundsBatch = { rounds };
  if (input.isInit) {
    batch.channels = [
      { name: "Primary Site", description: "Where the disease originates.", oxygen: 40, pH: 7, density: "High", colorHint: "red" },
      { name: "Bloodstream", description: "Systemic circulation and immune transport.", oxygen: 90, pH: 7.4, density: "Low", colorHint: "blue" },
      { name: "Lymph Node", description: "Immune coordination hub.", oxygen: 60, pH: 7.2, density: "Medium", colorHint: "green" },
    ];
    batch.initial_population = { healthy: 150, diseased: 50, immune: 60, mutating: 10 };
  }
  return batch;
}

export interface SafeRoundsResult {
  batch: RoundsBatch;
  /** roundNum values that were produced by the deterministic fallback rather
   * than the model, so the UI can be honest about degraded runs. */
  degradedRounds: number[];
}

export async function generateRoundsSafe(input: RoundsInput): Promise<SafeRoundsResult> {
  const MAX_ATTEMPTS = 3;
  const user = buildUserPrompt(input);

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const raw = await callGroq({
        task: "simulation_round",
        system: SIMULATION_SYSTEM_PROMPT,
        user,
      });
      const parsed = roundsBatchSchema.parse(JSON.parse(raw));
      if (parsed.rounds.length === 0) throw new Error("Model returned zero rounds");
      return { batch: normalizeBatch(parsed), degradedRounds: [] };
    } catch (err: any) {
      // failed_generation carries the truncated output — the fastest way to
      // confirm a length problem. Keep it in the server log only.
      console.error(
        `[sim] rounds ${input.roundStart}+ attempt ${attempt} failed:`,
        err?.error?.error?.failed_generation ?? err?.message ?? err,
      );
      if (attempt === MAX_ATTEMPTS) {
        console.error(`[sim] rounds ${input.roundStart}+ falling back to deterministic step`);
        const batch = fallbackBatch(input);
        return { batch, degradedRounds: batch.rounds.map((r) => r.roundNum) };
      }
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }

  const batch = fallbackBatch(input);
  return { batch, degradedRounds: batch.rounds.map((r) => r.roundNum) };
}
