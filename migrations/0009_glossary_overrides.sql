-- Glossary entries promoted at runtime from the jargon-gap admin review page
-- (server/findings/glossaryAdmin.ts). shared/glossary.ts ships as a static,
-- source-controlled array — a running server has no guarantee of a writable,
-- source-adjacent filesystem in production, so runtime additions live here
-- instead and are replayed into memory at server startup.
CREATE TABLE IF NOT EXISTS "glossary_overrides" (
  "term" text PRIMARY KEY,
  "definition" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);
