/**
 * Early-warning check for Groq model deprecations.
 *
 * The 16 Aug 2026 outage (llama-3.3-70b-versatile / llama-3.1-8b-instant both
 * decommissioned) was announced by Groq nearly two months ahead of time but
 * only discovered here as a mystery 500 a week after it actually took every
 * AI feature down. This polls Groq's own model list and logs loudly the
 * moment a configured model ID drops off it — at boot and on a weekly cron —
 * so the next deprecation is a scheduled one-line change in model.ts instead
 * of an incident.
 */
import { MODELS } from "./model.js";

async function listActiveModelIds(apiKey: string): Promise<Set<string>> {
  const OpenAI = (await import("openai")).default;
  const client = new OpenAI({ apiKey, baseURL: "https://api.groq.com/openai/v1" });
  const res = await client.models.list();
  return new Set((res.data as Array<{ id: string }>).map((m) => m.id));
}

export async function checkModelHealth(): Promise<void> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    console.log("[model-health] GROQ_API_KEY not configured — skipping model health check");
    return;
  }

  let active: Set<string>;
  try {
    active = await listActiveModelIds(apiKey);
  } catch (err) {
    // A transient network/auth hiccup here must never block or crash boot —
    // this check is advisory, not a gate.
    console.error("[model-health] couldn't reach Groq's model list (will retry on the next scheduled check):", err);
    return;
  }

  const missing = Object.entries(MODELS).filter(([, id]) => !active.has(id));
  if (missing.length > 0) {
    console.error(
      `[model-health] ⚠️  ${missing.length} configured Groq model(s) are NO LONGER ACTIVE:\n` +
        missing.map(([key, id]) => `    ${key} → "${id}"`).join("\n") +
        `\n[model-health] Every AI feature routed to the affected tier(s) is failing right now. ` +
        `See https://console.groq.com/docs/deprecations and update MODELS in server/ai/model.ts.`,
    );
  } else {
    console.log(`[model-health] ✓ all ${Object.keys(MODELS).length} configured Groq models are active`);
  }
}
