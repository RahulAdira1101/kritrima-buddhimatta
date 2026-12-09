/**
 * Claude fallback adapter. Used only when Groq (primary and secondary keys)
 * is out of capacity for a Tier 2+ task — never a replacement for Groq, and
 * never called for Tier 1 tasks (rephrasing already-established facts isn't
 * worth the extra provider cost).
 */

let cachedClient: any = null;

function getClient() {
  if (cachedClient) return cachedClient;
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  // Lazy import: most requests never touch Claude, so don't pay the module
  // load cost on every server start.
  cachedClient = { apiKey };
  return cachedClient;
}

const CLAUDE_MODEL = "claude-3-5-sonnet-20241022";

export interface CallClaudeOptions {
  system: string;
  user: string;
  extraMessages?: Array<{ role: "user" | "assistant"; content: string }>;
  maxTokens: number;
  temperature?: number;
  jsonMode?: boolean;
}

/** Returns null (not an error) when ANTHROPIC_API_KEY isn't configured, so
 * callers can treat "no Claude available" the same as "no backup Groq key
 * available" — skip it and let the original error surface. */
export async function callClaude(opts: CallClaudeOptions): Promise<string | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;

  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const client = new Anthropic({ apiKey });

  const jsonReminder = opts.jsonMode
    ? "\n\nRespond with ONLY valid JSON — no markdown, no code fences, no commentary before or after the JSON object."
    : "";

  const message = await client.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: opts.maxTokens,
    temperature: opts.temperature ?? 0.7,
    system: opts.system + jsonReminder,
    messages: [
      ...(opts.extraMessages ?? []),
      { role: "user", content: opts.user },
    ] as any,
  });

  const block = message.content?.find((b: any) => b.type === "text") as any;
  let text: string = block?.text?.trim() ?? "";

  // Claude sometimes wraps JSON in a code fence despite instructions; strip it.
  if (opts.jsonMode) {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) text = fenced[1].trim();
  }

  return text;
}
