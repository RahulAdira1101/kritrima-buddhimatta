/**
 * Tap-to-reveal glossary term component.
 *
 * Renders a medical term as an underlined, tappable word. Tapping it opens a
 * small tooltip with a plain-English definition. Tapping again (or anywhere
 * outside) closes it.
 *
 * Usage inside plain text:
 *   annotateWithGlossary("annular tear at L4-L5", GLOSSARY_MAP)
 *   // → ["", <GlossaryTerm term="annular tear" definition="…" />, " at L4-L5"]
 *
 * The annotation helper is exported from this file so callers only need one
 * import.
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import type { ReactNode } from 'react';
import { GLOSSARY_MAP } from './glossary';

// ─── GlossaryTerm ─────────────────────────────────────────────────────────────

interface GlossaryTermProps {
  /** The term as it appears in the source text (original casing preserved). */
  term: string;
  /** One-sentence plain-English definition. */
  definition: string;
}

export function GlossaryTerm({ term, definition }: GlossaryTermProps) {
  const [open, setOpen] = useState(false);
  /**
   * When true the tooltip anchors to the right edge of the trigger instead of
   * the left. Set whenever the trigger sits in the right half of the viewport
   * so the tooltip always stays within the visible area on narrow screens.
   */
  const [flipRight, setFlipRight] = useState(false);
  /**
   * When true the tooltip anchors above the trigger instead of below.
   * Set whenever the trigger's bottom edge is in the lower half of the
   * viewport so the tooltip stays visible on short screens (landscape phones).
   */
  const [flipUp, setFlipUp] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  // Close on outside click / tap
  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent | TouchEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [open]);

  /**
   * Check the trigger's horizontal position before opening the tooltip.
   * If the left edge of the trigger is in the right half of the viewport we
   * flip the tooltip so it grows leftward (right-0) rather than rightward
   * (left-0). This prevents the tooltip from overflowing on 320–375 px screens.
   */
  const handleToggle = useCallback(() => {
    if (!open && ref.current) {
      const rect = ref.current.getBoundingClientRect();
      setFlipRight(rect.left > window.innerWidth / 2);
      setFlipUp(rect.bottom > window.innerHeight / 2);
    }
    setOpen((v) => !v);
  }, [open]);

  return (
    <span ref={ref} className="relative inline">
      <button
        type="button"
        onClick={handleToggle}
        className={[
          'underline decoration-dotted underline-offset-2 cursor-help',
          'text-clinical-ink/80 hover:text-clinical-ink transition-colors',
          open ? 'text-clinical-ink' : '',
        ].join(' ')}
        aria-expanded={open}
        aria-label={`Definition: ${term}`}
      >
        {term}
      </button>

      {open && (
        <span
          role="tooltip"
          className={[
            // Vertical anchor: above the term on short viewports, below otherwise.
            flipUp ? 'absolute z-20 bottom-full mb-1' : 'absolute z-20 top-full mt-1',
            // Anchor direction: right-0 when near the right edge, left-0 otherwise.
            flipRight ? 'right-0' : 'left-0',
            // Width is capped so the tooltip never exceeds the viewport width
            // minus a 1 rem gutter on each side, regardless of anchor direction.
            'w-64 max-w-[min(16rem,calc(100vw-2rem))]',
            'rounded-sm border border-clinical-ink bg-clinical-bg',
            'px-3 py-2 shadow-lg',
            'text-xs font-sans font-normal leading-relaxed text-clinical-muted',
            'not-italic', // reset any inherited italic from mono context
          ].join(' ')}
        >
          <span className="block font-semibold text-[11px] uppercase tracking-wide text-clinical-muted/60 mb-1">
            {term}
          </span>
          {definition}
        </span>
      )}
    </span>
  );
}

// ─── annotateWithGlossary ─────────────────────────────────────────────────────

/**
 * Scans `text` for known glossary terms and wraps each match in a
 * `<GlossaryTerm>` component. Returns an array of strings and React nodes
 * suitable for rendering inside a `<p>` or `<span>`.
 *
 * Matching is case-insensitive; the original casing from the source text is
 * preserved as the visible label.
 *
 * Longer terms are matched first to avoid partial overlaps (e.g. "disc bulge"
 * is matched before "disc").
 *
 * @param text - The raw medical text to annotate.
 * @param glossaryMap - Map of lower-cased term → definition. Defaults to the
 *   built-in GLOSSARY_MAP.
 */
export function annotateWithGlossary(
  text: string,
  glossaryMap: Map<string, string> = GLOSSARY_MAP,
): ReactNode[] {
  if (!text || glossaryMap.size === 0) return [text];

  // Sort terms longest-first to prevent shorter terms from eating part of a
  // longer match (e.g. "disc" shadowing "disc herniation").
  const terms = Array.from(glossaryMap.keys()).sort((a, b) => b.length - a.length);

  // Escape special regex characters in each term before building the pattern.
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

  // Wrap each alternative in \b…\b so we only match whole tokens, never
  // substrings of larger words or codes.
  // Examples of false positives this prevents:
  //   "ast"  must NOT match inside "contrast"
  //   "t1"   must NOT match inside "T12" or "T10"
  //   "alt"  must NOT match inside "exalt" or "halt"
  // All glossary terms start and end with word characters (\w), so the outer
  // \b on the non-capturing group is safe for both single-word and multi-word
  // terms (the space inside a phrase is not a word boundary).
  const pattern = new RegExp(`(\\b(?:${escaped.join('|')})\\b)`, 'gi');

  const parts = text.split(pattern);

  return parts.map((part, i) => {
    const lower = part.toLowerCase();
    const definition = glossaryMap.get(lower);
    if (definition) {
      return <GlossaryTerm key={i} term={part} definition={definition} />;
    }
    return part;
  });
}
