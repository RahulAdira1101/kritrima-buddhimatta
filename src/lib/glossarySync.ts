/**
 * Keeps the client's in-page glossary tooltips (GLOSSARY_MAP, imported by
 * GlossaryTerm.tsx) up to date with entries a reviewer promotes from the
 * jargon-gap admin page — without needing a fresh JS bundle.
 *
 * GLOSSARY_MAP is a plain mutable Map exported from shared/glossary.ts.
 * annotateWithGlossary() reads it fresh on every render (it's the default
 * parameter value, re-evaluated on each call, and Maps are mutated in
 * place), so adding an entry here is picked up by any glossary term already
 * on screen or rendered afterward — no reload required.
 */
import { GLOSSARY_MAP } from '../components/findings/glossary';

/** Immediately reflect a freshly-added term in the running page. */
export function applyGlossaryEntryLocally(term: string, definition: string): void {
  GLOSSARY_MAP.set(term.trim().toLowerCase(), definition.trim());
}

/**
 * Pull the full glossary from the server and merge in any terms this page's
 * bundle doesn't already know about (i.e. added via the admin page since
 * this JS was built). Safe to call repeatedly — existing entries are left
 * untouched, and network failures are swallowed since this is a best-effort
 * background sync, never a blocking dependency for rendering findings.
 */
export async function syncGlossaryFromServer(): Promise<void> {
  try {
    const res = await fetch('/api/glossary');
    if (!res.ok) return;
    const data = await res.json();
    const entries: Array<{ term: string; definition: string }> = Array.isArray(data?.glossary) ? data.glossary : [];
    for (const { term, definition } of entries) {
      if (typeof term !== 'string' || typeof definition !== 'string') continue;
      const key = term.toLowerCase();
      if (!GLOSSARY_MAP.has(key)) {
        GLOSSARY_MAP.set(key, definition);
      }
    }
  } catch {
    // Best-effort — the bundled GLOSSARY_MAP is still fully usable on its own.
  }
}
