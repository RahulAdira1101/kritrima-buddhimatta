/**
 * Server-side re-export of the shared glossary.
 *
 * The canonical data lives at shared/glossary.ts — add new terms there.
 * Both this file and src/components/findings/glossary.ts import from that
 * single source so the two sides can never drift apart.
 */

export type { GlossaryEntry } from "../../shared/glossary.js";
export { GLOSSARY, GLOSSARY_MAP } from "../../shared/glossary.js";
