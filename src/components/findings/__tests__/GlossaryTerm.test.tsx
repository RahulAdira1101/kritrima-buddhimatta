/**
 * @vitest-environment jsdom
 *
 * Tests for GlossaryTerm and annotateWithGlossary.
 *
 * Section 1 – tooltip positioning on narrow screens (320–375 px).
 *   Ensures the tooltip flips to right-0 when the term sits in the right half
 *   of the viewport, preventing horizontal overflow without scroll.
 *
 * Section 2 – annotateWithGlossary boundary-aware annotation.
 *   Critical focus: the regex must match only whole tokens so short terms like
 *   "ast", "t1", "alt", "bun" never match inside larger words or codes.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { GlossaryTerm, annotateWithGlossary } from '../GlossaryTerm';
import { GLOSSARY, GLOSSARY_MAP } from '../glossary';

// ─── helpers ─────────────────────────────────────────────────────────────────

/**
 * Flatten an annotated node array to a plain string of the matched term
 * labels (for positive-case checks) or all text nodes (for negative-case
 * checks where we want to confirm nothing extra was matched).
 */
function matchedTerms(text: string, map = GLOSSARY_MAP): string[] {
  const nodes = annotateWithGlossary(text, map);
  const matched: string[] = [];
  for (const node of nodes) {
    if (typeof node === 'string') continue;
    // React element — pull the `term` prop
    const el = node as React.ReactElement<{ term: string }>;
    matched.push(el.props.term.toLowerCase());
  }
  return matched;
}

function hasNoMatch(text: string, map = GLOSSARY_MAP): boolean {
  return matchedTerms(text, map).length === 0;
}

// ─── negative cases — must NOT match ─────────────────────────────────────────

describe('annotateWithGlossary — false-positive prevention', () => {
  it('does not match "ast" inside "contrast" (substring boundary)', () => {
    // "contrast" contains "ast" as a substring; the word boundary must prevent
    // the AST (liver enzyme) definition from appearing on a non-AST word.
    // Use a minimap with only "ast" so "contrast enhancement" doesn't confound.
    const miniMap = new Map([['ast', 'Aspartate aminotransferase — a liver enzyme.']]);
    expect(hasNoMatch('the contrast agent was injected', miniMap)).toBe(true);
  });

  it('does not match "t1" inside "T12"', () => {
    expect(hasNoMatch('at the T12-L1 junction', GLOSSARY_MAP)).toBe(true);
  });

  it('does not match "t1" inside "T10" or "T11"', () => {
    expect(hasNoMatch('T10-T11 vertebral level', GLOSSARY_MAP)).toBe(true);
  });

  it('does not match "t2" inside "T20" or "T12"', () => {
    expect(hasNoMatch('T12-L1 level on T20-weighted image', GLOSSARY_MAP)).toBe(true);
  });

  it('does not match "alt" inside "exalt" or "halt"', () => {
    const miniMap = new Map([['alt', 'Alanine aminotransferase — a liver enzyme.']]);
    expect(hasNoMatch('the patient was told to halt exaltation', miniMap)).toBe(true);
  });

  it('does not match "bun" inside "bundle"', () => {
    const miniMap = new Map([['bun', 'Blood urea nitrogen — measures urea in the blood.']]);
    expect(hasNoMatch('the neurovascular bundle was intact', miniMap)).toBe(true);
  });

  it('does not match "esr" inside "reservoir"', () => {
    const miniMap = new Map([['esr', 'Erythrocyte sedimentation rate.']]);
    expect(hasNoMatch('the fluid reservoir was noted', miniMap)).toBe(true);
  });

  it('does not match "mcv" inside "recovery"', () => {
    const miniMap = new Map([['mcv', 'Mean corpuscular volume.']]);
    expect(hasNoMatch('full recovery expected', miniMap)).toBe(true);
  });

  it('returns the original string unchanged when no terms are present', () => {
    const nodes = annotateWithGlossary('no jargon here at all');
    expect(nodes).toHaveLength(1);
    expect(nodes[0]).toBe('no jargon here at all');
  });

  it('returns the original string when glossary map is empty', () => {
    const nodes = annotateWithGlossary('thecal sac noted', new Map());
    expect(nodes).toHaveLength(1);
    expect(nodes[0]).toBe('thecal sac noted');
  });
});

// ─── positive cases — MUST match ─────────────────────────────────────────────

describe('annotateWithGlossary — correct matches', () => {
  it('matches a standalone multi-word term', () => {
    const terms = matchedTerms('thecal sac is indented');
    expect(terms).toContain('thecal sac');
  });

  it('matches case-insensitively', () => {
    const terms = matchedTerms('Annular Tear noted at L4-L5');
    expect(terms).toContain('annular tear');
  });

  it('matches a term at the very start of the string', () => {
    const terms = matchedTerms('Disc bulge causing narrowing');
    expect(terms).toContain('disc bulge');
  });

  it('matches a term at the very end of the string', () => {
    const terms = matchedTerms('narrowing of the lateral recess');
    expect(terms).toContain('lateral recess');
  });

  it('matches a term followed by punctuation', () => {
    const terms = matchedTerms('annular tear, causing pain');
    expect(terms).toContain('annular tear');
  });

  it('matches multiple different terms in one string', () => {
    const terms = matchedTerms('annular tear at the thecal sac level');
    expect(terms).toContain('annular tear');
    expect(terms).toContain('thecal sac');
  });

  it('matches the longer term when a shorter prefix also exists in the glossary', () => {
    // "ligamentum flavum hypertrophy" should win over "ligamentum flavum"
    const terms = matchedTerms('ligamentum flavum hypertrophy was observed');
    expect(terms).toContain('ligamentum flavum hypertrophy');
    expect(terms).not.toContain('ligamentum flavum');
  });

  it('matches "t1" and "t2" as standalone MRI scan-type labels', () => {
    const termsT1 = matchedTerms('seen on T1 imaging');
    expect(termsT1).toContain('t1');

    const termsT2 = matchedTerms('bright on T2 weighted sequence');
    expect(termsT2).toContain('t2');
  });

  it('matches a short abbreviation like "ALT" when it stands alone', () => {
    const terms = matchedTerms('ALT was elevated at 78 U/L');
    expect(terms).toContain('alt');
  });

  it('matches "AST" standing alone', () => {
    const terms = matchedTerms('AST 55, ALT 78');
    expect(terms).toContain('ast');
    expect(terms).toContain('alt');
  });

  it('preserves original casing in the matched term prop', () => {
    const nodes = annotateWithGlossary('Thecal Sac is noted');
    const el = nodes.find((n) => typeof n !== 'string') as React.ReactElement<{ term: string }>;
    // The visible label should use the casing from the source text
    expect(el.props.term).toBe('Thecal Sac');
  });
});

// ─── tooltip positioning — narrow-screen clip prevention ──────────────────────

describe('GlossaryTerm — tooltip positioning on narrow screens', () => {
  const TERM = 'annular tear';
  const DEFINITION = 'A tear in the outer ring of a spinal disc.';

  // Helpers to fake getBoundingClientRect so we can simulate left / right edge
  function mockTermPosition(left: number, viewportWidth: number) {
    // Mock the span element's getBoundingClientRect
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      left,
      right: left + 80,
      top: 100,
      bottom: 116,
      width: 80,
      height: 16,
      x: left,
      y: 100,
      toJSON: () => ({}),
    } as DOMRect);
    // Mock the viewport width
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: viewportWidth,
    });
  }

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('anchors tooltip to the left (left-0) when the term is in the left half of a 375 px viewport', () => {
    // Term starts at x=20 — well within the left half (< 187 px)
    mockTermPosition(20, 375);

    render(<GlossaryTerm term={TERM} definition={DEFINITION} />);
    fireEvent.click(screen.getByRole('button', { name: /Definition: annular tear/i }));

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip.className).toContain('left-0');
    expect(tooltip.className).not.toContain('right-0');
  });

  it('anchors tooltip to the right (right-0) when the term is in the right half of a 375 px viewport', () => {
    // Term starts at x=280 — past the midpoint (187 px), near the right edge
    mockTermPosition(280, 375);

    render(<GlossaryTerm term={TERM} definition={DEFINITION} />);
    fireEvent.click(screen.getByRole('button', { name: /Definition: annular tear/i }));

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip.className).toContain('right-0');
    expect(tooltip.className).not.toContain('left-0');
  });

  it('anchors tooltip to the right (right-0) on a 320 px viewport when the term is past center', () => {
    // Term starts at x=200 on a 320 px screen (midpoint = 160 px) → flip
    mockTermPosition(200, 320);

    render(<GlossaryTerm term={TERM} definition={DEFINITION} />);
    fireEvent.click(screen.getByRole('button', { name: /Definition: annular tear/i }));

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip.className).toContain('right-0');
    expect(tooltip.className).not.toContain('left-0');
  });

  it('tooltip carries the max-width clamp that caps it at viewport width minus 2 rem', () => {
    mockTermPosition(20, 375);

    render(<GlossaryTerm term={TERM} definition={DEFINITION} />);
    fireEvent.click(screen.getByRole('button', { name: /Definition: annular tear/i }));

    const tooltip = screen.getByRole('tooltip');
    // The clamp class must be present regardless of anchor direction
    expect(tooltip.className).toMatch(/max-w-\[min\(16rem,calc\(100vw-2rem\)\)\]/);
  });

  it('displays the term label and definition inside the tooltip', () => {
    mockTermPosition(20, 375);

    render(<GlossaryTerm term={TERM} definition={DEFINITION} />);
    fireEvent.click(screen.getByRole('button', { name: /Definition: annular tear/i }));

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip).toHaveTextContent(TERM);
    expect(tooltip).toHaveTextContent(DEFINITION);
  });
});

// ─── tooltip positioning — vertical flip on short viewports ──────────────────

describe('GlossaryTerm — vertical flip on short viewports (landscape phones)', () => {
  const TERM = 'annular tear';
  const DEFINITION = 'A tear in the outer ring of a spinal disc.';

  /**
   * Mock both horizontal position and the viewport dimensions so we can
   * simulate a landscape phone (e.g. 360 × 360 px) where a term near the
   * bottom of the scrollable area would push the tooltip below the fold.
   */
  function mockTermRect({
    left,
    bottom,
    viewportWidth,
    viewportHeight,
  }: {
    left: number;
    bottom: number;
    viewportWidth: number;
    viewportHeight: number;
  }) {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      left,
      right: left + 80,
      top: bottom - 16,
      bottom,
      width: 80,
      height: 16,
      x: left,
      y: bottom - 16,
      toJSON: () => ({}),
    } as DOMRect);
    vi.stubGlobal('innerWidth', viewportWidth);
    vi.stubGlobal('innerHeight', viewportHeight);
  }

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('opens tooltip ABOVE the term (bottom-full) when the trigger bottom is in the lower half of a 360×360 viewport', () => {
    // bottom=280 is past the midpoint (180 px) on a 360 px tall viewport → flip up
    mockTermRect({ left: 20, bottom: 280, viewportWidth: 360, viewportHeight: 360 });

    render(<GlossaryTerm term={TERM} definition={DEFINITION} />);
    fireEvent.click(screen.getByRole('button', { name: /Definition: annular tear/i }));

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip.className).toContain('bottom-full');
    expect(tooltip.className).not.toContain('top-full');
  });

  it('opens tooltip BELOW the term (top-full) when the trigger bottom is in the upper half of a 360×360 viewport', () => {
    // bottom=80 is well above the midpoint → no vertical flip
    mockTermRect({ left: 20, bottom: 80, viewportWidth: 360, viewportHeight: 360 });

    render(<GlossaryTerm term={TERM} definition={DEFINITION} />);
    fireEvent.click(screen.getByRole('button', { name: /Definition: annular tear/i }));

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip.className).toContain('top-full');
    expect(tooltip.className).not.toContain('bottom-full');
  });

  it.each([
    { corner: 'top-left', left: 8, bottom: 24, vertical: 'top-full', horizontal: 'left-0', oppositeVertical: 'bottom-full', oppositeHorizontal: 'right-0' },
    { corner: 'top-right', left: 232, bottom: 24, vertical: 'top-full', horizontal: 'right-0', oppositeVertical: 'bottom-full', oppositeHorizontal: 'left-0' },
    { corner: 'bottom-left', left: 8, bottom: 352, vertical: 'bottom-full', horizontal: 'left-0', oppositeVertical: 'top-full', oppositeHorizontal: 'right-0' },
    { corner: 'bottom-right', left: 232, bottom: 352, vertical: 'bottom-full', horizontal: 'right-0', oppositeVertical: 'top-full', oppositeHorizontal: 'left-0' },
  ])('uses $vertical and $horizontal near the $corner corner of a 320×360 viewport', ({
    left, bottom, vertical, horizontal, oppositeVertical, oppositeHorizontal,
  }) => {
    // The 80×16 trigger stays 8 px inside each edge of the small viewport.
    mockTermRect({ left, bottom, viewportWidth: 320, viewportHeight: 360 });

    render(<GlossaryTerm term={TERM} definition={DEFINITION} />);
    fireEvent.click(screen.getByRole('button', { name: /Definition: annular tear/i }));

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip).toHaveClass(vertical, horizontal);
    expect(tooltip).not.toHaveClass(oppositeVertical);
    expect(tooltip).not.toHaveClass(oppositeHorizontal);
  });
});

// ─── shared glossary integrity ────────────────────────────────────────────────

describe('shared glossary — data integrity', () => {
  it('GLOSSARY array is non-empty (shared/glossary.ts has at least one entry)', () => {
    expect(GLOSSARY.length).toBeGreaterThan(0);
  });

  it('GLOSSARY_MAP is non-empty and derived from the same shared source', () => {
    expect(GLOSSARY_MAP.size).toBeGreaterThan(0);
    // Every entry in GLOSSARY must appear in GLOSSARY_MAP under its lower-cased key.
    for (const entry of GLOSSARY) {
      expect(GLOSSARY_MAP.has(entry.term.toLowerCase())).toBe(true);
    }
  });

  it('a spot-checked term ("thecal sac") resolves to the correct definition', () => {
    const definition = GLOSSARY_MAP.get('thecal sac');
    expect(definition).toBeDefined();
    expect(definition).toMatch(/spinal cord/i);
  });

  it('a spot-checked abbreviation ("alt") resolves to a definition mentioning the liver', () => {
    const definition = GLOSSARY_MAP.get('alt');
    expect(definition).toBeDefined();
    expect(definition).toMatch(/liver/i);
  });
});

// ─── synthetic term — end-to-end: shared glossary → tooltip ──────────────────

describe('shared glossary → GlossaryTerm tooltip — end-to-end', () => {
  /**
   * Inject a synthetic term into a fresh Map (not the real GLOSSARY_MAP so the
   * test stays isolated) and verify that:
   *   1. annotateWithGlossary wraps it in a GlossaryTerm element.
   *   2. Clicking that element reveals a tooltip that contains both the term
   *      label and the definition text.
   *
   * This proves that adding a new entry to shared/glossary.ts is sufficient for
   * the term to appear in the UI — no other step is needed.
   */
  it('a new term added to the glossary map appears in the rendered tooltip without any extra steps', () => {
    const syntheticTerm = 'test stenosis';
    const syntheticDefinition = 'A synthetic narrowing used only in automated tests.';
    const testMap = new Map<string, string>([[syntheticTerm, syntheticDefinition]]);

    // annotateWithGlossary should produce a GlossaryTerm element for the term.
    const nodes = annotateWithGlossary(`There is mild ${syntheticTerm} at L3.`, testMap);
    const element = nodes.find((n) => typeof n !== 'string') as React.ReactElement<{
      term: string;
      definition: string;
    }>;

    expect(element).toBeDefined();
    expect(element.props.term.toLowerCase()).toBe(syntheticTerm);
    expect(element.props.definition).toBe(syntheticDefinition);

    // Render the element and confirm the tooltip shows the definition on click.
    // Provide a stable mock position so the tooltip renders below-left.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 20,
      right: 100,
      top: 80,
      bottom: 96,
      width: 80,
      height: 16,
      x: 20,
      y: 80,
      toJSON: () => ({}),
    } as DOMRect);
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 667 });

    render(element);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`Definition: ${syntheticTerm}`, 'i') }));

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip).toHaveTextContent(syntheticTerm);
    expect(tooltip).toHaveTextContent(syntheticDefinition);

    vi.restoreAllMocks();
  });
});
