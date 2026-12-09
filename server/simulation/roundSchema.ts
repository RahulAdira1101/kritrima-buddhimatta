import { z } from "zod";

/**
 * Hard caps that make the maximum possible model output length knowable in
 * advance. The disease-simulation 400 ("Failed to generate JSON") happened
 * because late-round batches produced more text than max_tokens allowed and
 * the JSON was truncated mid-object. Bounding every array/string keeps the
 * worst-case reply size constant across the whole run.
 */
export const MAX_MESSAGES_PER_CHANNEL = 3;
export const MAX_ROUNDS_PER_BATCH = 5;

export const CELL_TYPES = [
  "diseased",
  "healthy",
  "immune",
  "mutating",
  "molecular",
  "env",
] as const;

export const agentMessageSchema = z.object({
  agent: z.string().min(1).max(80),
  cellType: z.string().min(1).max(20),
  message: z.string().min(1).max(400),
});

export const deltaSchema = z.object({
  healthy: z.number().int(),
  diseased: z.number().int(),
  immune: z.number().int(),
  mutating: z.number().int(),
});

export const roundSchema = z.object({
  roundNum: z.number().int(),
  channel_messages: z.record(z.string(), z.array(agentMessageSchema)),
  delta: deltaSchema,
  keyEvent: z.string().max(200).nullable().optional().default(null),
});

export const channelDefSchema = z.object({
  name: z.string().min(1).max(60),
  description: z.string().max(200).optional().default(""),
  oxygen: z.number().optional(),
  pH: z.number().optional(),
  density: z.string().optional(),
  colorHint: z.string().optional(),
});

export const populationSchema = z.object({
  healthy: z.number().int().nonnegative(),
  diseased: z.number().int().nonnegative(),
  immune: z.number().int().nonnegative(),
  mutating: z.number().int().nonnegative(),
});

export const roundsBatchSchema = z.object({
  channels: z.array(channelDefSchema).optional(),
  initial_population: populationSchema.optional(),
  rounds: z.array(roundSchema),
});

export type RoundResult = z.infer<typeof roundSchema>;
export type RoundsBatch = z.infer<typeof roundsBatchSchema>;
export type Counts = z.infer<typeof populationSchema>;
