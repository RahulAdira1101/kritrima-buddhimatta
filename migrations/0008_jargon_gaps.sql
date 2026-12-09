-- Persist the jargon-gap accumulator (server/findings/jargonGaps.ts) so
-- counts survive a server restart instead of resetting to zero every time.
-- Low-frequency-but-real jargon terms need to accumulate hits across many
-- restarts before a reviewer notices them; an in-memory-only counter never
-- gets there.
CREATE TABLE IF NOT EXISTS "jargon_gaps" (
  "term" text PRIMARY KEY,
  "count" integer NOT NULL DEFAULT 0,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);
