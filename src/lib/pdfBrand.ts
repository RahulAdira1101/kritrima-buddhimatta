/**
 * Brand tokens for the documents a patient keeps — the jsPDF exports and the
 * printable diet-chart HTML.
 *
 * The on-screen app consumes the brand system through Tailwind classes
 * (`tailwind.config.js` + `src/index.css`). A PDF has no stylesheet and a
 * standalone printable HTML file has no Tailwind build, so both have to name
 * the palette literally. This module is the single place where those literals
 * live, so the exports stay in step with the app instead of drifting into
 * whatever hexes each call site happened to hardcode.
 *
 * The four zone colours keep the same fixed clinical meaning they carry
 * everywhere else — Emerald = healthy / done, Amber = watch, deep Amber =
 * discuss with a doctor, Alert Red = risk, Teal = neutral / informational.
 * Anything decorative (a masthead, a progress pill, a "why this food works"
 * card) must use a brand identity hue instead, or the document states a
 * clinical verdict it does not mean.
 */

export type Rgb = [number, number, number];

/** Palette as jsPDF RGB triples (setFillColor / setTextColor / setDrawColor). */
export const PDF_COLOR = {
  // ── Foundation / neutrals ────────────────────────────────────────────────
  navy: [11, 20, 55] as Rgb, // Midnight Navy — masthead fill, primary text
  indigo: [30, 42, 94] as Rgb, // Deep Indigo — secondary dark
  ink: [11, 20, 55] as Rgb, // body text
  muted: [107, 116, 136] as Rgb, // Charcoal — secondary / meta text
  slate: [152, 160, 179] as Rgb, // captions, placeholders, footers
  border: [226, 230, 238] as Rgb, // Fog hairline
  bg: [245, 247, 251] as Rgb, // Cloud
  mist: [238, 242, 251] as Rgb, // section fill
  surface: [255, 255, 255] as Rgb,

  // ── Action ───────────────────────────────────────────────────────────────
  primary: [17, 83, 192] as Rgb, // Cobalt — the action colour
  primaryDeep: [14, 69, 160] as Rgb,
  /** Legible on the navy masthead. */
  onNavyMuted: [176, 189, 217] as Rgb,

  // ── Four-zone system (fills) + their text-safe `-deep` siblings ─────────
  normal: [16, 185, 129] as Rgb, // Emerald — healthy / in range / done
  normalDeep: [10, 125, 90] as Rgb,
  monitor: [245, 158, 11] as Rgb, // Amber — worth watching
  monitorDeep: [138, 90, 11] as Rgb,
  discuss: [217, 119, 6] as Rgb, // deep Amber — discuss with a doctor
  discussDeep: [146, 64, 14] as Rgb,
  urgent: [255, 107, 107] as Rgb, // Alert Red — clinical risk only
  urgentDeep: [194, 44, 44] as Rgb,
  teal: [20, 184, 166] as Rgb, // Teal — neutral / informational
  tealDeep: [11, 122, 110] as Rgb,

  // ── Identity hues, for decoration that must not read as a verdict ───────
  violet: [122, 47, 192] as Rgb,
  coral: [226, 77, 102] as Rgb,
} as const;

/**
 * The three brand faces, mapped onto jsPDF's standard-14 fonts.
 *
 * Georgia, Calibri and Consolas cannot be handed to jsPDF as-is — a PDF only
 * renders a face it embeds or one of the 14 built-ins, and the app's webfont
 * substitutes (Gelasio / Carlito / Inconsolata) are woff2, which jsPDF cannot
 * embed. Times / Helvetica / Courier are built into every PDF reader, so they
 * always render, and they keep the three-register distinction the brand system
 * is actually about: a serif display voice, a sans body voice, and a mono
 * voice for anything numeric.
 *
 *   display → headings and the document title   (Georgia's register)
 *   body    → body copy, labels, prose          (Calibri's register)
 *   mono    → lab values, dates, IDs, eyebrows  (Consolas' register)
 */
export const PDF_FONT = {
  display: 'times',
  body: 'helvetica',
  mono: 'courier',
} as const;

/**
 * Characters jsPDF's standard-14 fonts can actually encode (WinAnsi / cp1252),
 * beyond plain ASCII. A built-in font has no glyph for anything outside this
 * set, and jsPDF does not warn — it drops the character or emits a wrong one,
 * so `KRITRIMA BUDDHIMATTĀ` printed as `KRITRIMA BUDDHIMATT` and an `↑7%`
 * became `H7%`. Silent corruption in a document about someone's health is
 * worse than a visibly plain substitute.
 */
const WINANSI_HIGH =
  '\u20AC\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u017D' +
  '\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u017E\u0178' +
  '\u00A0¡¢£¤¥¦§¨©ª«¬\u00AD®¯°±²³´µ¶·¸¹º»¼½¾¿' +
  'ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÙÚÛÜÝÞß' +
  'àáâãäåæçèéêëìíîïðñòóôõö÷øùúûüýþÿ';

/**
 * Symbols the reports genuinely emit that cp1252 has no code point for.
 *
 * Clinical notation is spelled out rather than dropped: silently deleting the
 * exponent from "10⁹/L" turns a normal white-cell count into 109/L, and losing
 * the β from "β-blocker" leaves "-blocker". A wrong number in a medical
 * document is far worse than a clumsy one.
 */
const PDF_SYMBOL_FALLBACK: Record<string, string> = {
  '\u2191': 'up ', '\u2193': 'down ', '\u2192': '->', '\u2190': '<-',
  '\u21D2': '=>', '\u2264': '<=', '\u2265': '>=', '\u2260': '!=',
  '\u2248': '~', '\u00D7': 'x', '\u2212': '-', '\u2044': '/',
  '\u2713': 'yes', '\u2717': 'no', '\u2026': '...', '\u2011': '-',
  '\u2032': "'", '\u2033': '"', '\u00B5': 'u',
  // Greek used in lab and pharmacology text.
  '\u03B1': 'alpha', '\u03B2': 'beta', '\u03B3': 'gamma', '\u03B4': 'delta',
  '\u03BA': 'kappa', '\u03BB': 'lambda', '\u03C3': 'sigma', '\u03C4': 'tau',
  '\u03C9': 'omega', '\u03C6': 'phi', '\u03B8': 'theta', '\u03B5': 'epsilon',
  '\u0394': 'delta', '\u03A9': 'omega', '\u03A3': 'sum', '\u03BC': '\u00B5',
  // Exponents — "10^9/L", never "109/L".
  '\u2070': '^0', '\u2074': '^4', '\u2075': '^5', '\u2076': '^6',
  '\u2077': '^7', '\u2078': '^8', '\u2079': '^9', '\u207B': '^-',
  '\u207A': '^+', '\u207F': '^n',
  // Subscripts, as in CO₂ / HbA₁c.
  '\u2080': '0', '\u2081': '1', '\u2082': '2', '\u2083': '3', '\u2084': '4',
  '\u2085': '5', '\u2086': '6', '\u2087': '7', '\u2088': '8', '\u2089': '9',
  // Fractions and degrees that appear in dosing and vitals.
  '\u2103': ' deg C', '\u2109': ' deg F', '\u221E': 'infinity',
};

const isWinAnsi = (ch: string) =>
  (ch >= ' ' && ch <= '~') || WINANSI_HIGH.includes(ch) || ch === '\n' || ch === '\t';

/**
 * Make a string safe to hand to jsPDF's built-in fonts.
 *
 * Order matters: a character cp1252 can render (é, ü, ñ, —, ’) is left exactly
 * as written — stripping those would needlessly flatten European names. Only
 * what the font cannot encode is converted: a known symbol via the table
 * above, otherwise the letter with its accent removed (Ā → A, ś → s). What
 * survives neither — a whole non-Latin script — is dropped, because jsPDF
 * would otherwise print mojibake; call sites that print a person's name must
 * therefore check for an empty result rather than print a blank.
 *
 * The real fix for non-Latin text is embedding a Unicode face, which the
 * standard-14 fonts cannot do.
 */
export function pdfSafeText(input: string): string {
  return pdfSafeTextWithLoss(input).text;
}

/**
 * `pdfSafeText`, plus whether anything had to be thrown away.
 *
 * `dropped` is true only when a character could be neither encoded, mapped,
 * nor reduced to its base letter — i.e. the output is missing content the
 * input had. Folding Ā to A or ↑ to "up" is a faithful rendering and does not
 * set it. Use it wherever a partial string would be misleading rather than
 * merely plainer: a patient's name printed as half its characters identifies
 * the wrong person, so those call sites should show an explicit notice
 * instead.
 */
export function pdfSafeTextWithLoss(input: string): { text: string; dropped: boolean } {
  if (!input) return { text: '', dropped: false };
  let out = '';
  let dropped = false;
  for (const ch of input) {
    if (isWinAnsi(ch)) { out += ch; continue; }
    const mapped = PDF_SYMBOL_FALLBACK[ch];
    if (mapped !== undefined) { out += mapped; continue; }
    const stripped = ch.normalize('NFD').replace(/\p{M}+/gu, '');
    if (stripped && [...stripped].every(isWinAnsi)) { out += stripped; continue; }
    // Unrepresentable — drop rather than emit a wrong glyph, and say so.
    dropped = true;
  }
  return { text: out, dropped };
}

/** Palette as CSS hex, for the printable/downloadable HTML documents. */
export const PRINT_COLOR = {
  navy: '#0B1437',
  indigo: '#1E2A5E',
  ink: '#0B1437',
  muted: '#5F6779',
  slate: '#98A0B3',
  border: '#E2E6EE',
  bg: '#F5F7FB',
  mist: '#EEF2FB',
  surface: '#FFFFFF',
  primary: '#1153C0',
  primaryDeep: '#0E45A0',
  normal: '#10B981',
  normalDeep: '#0A7D5A',
  monitor: '#F59E0B',
  monitorDeep: '#8A5A0B',
  discuss: '#D97706',
  discussDeep: '#92400E',
  urgent: '#FF6B6B',
  urgentDeep: '#C22C2C',
  teal: '#14B8A6',
  tealDeep: '#0B7A6E',
  violet: '#7A2FC0',
} as const;

/**
 * Font stacks for the printable HTML. A downloaded document has no build step,
 * so each stack names the brand face first, then its metric-compatible open
 * substitute, then a generic — the same order `tailwind.config.js` uses. The
 * document also links the substitutes from Google Fonts (see
 * `PRINT_FONT_LINK`) so a Linux/Android reader, which ships none of the three
 * brand faces, still renders the right shapes and page breaks when printed.
 */
export const PRINT_FONT = {
  display: 'Georgia, Gelasio, "Times New Roman", serif',
  body: 'Calibri, Carlito, "Segoe UI", system-ui, sans-serif',
  mono: 'Consolas, Inconsolata, "Cascadia Mono", Menlo, monospace',
} as const;

/** Same families index.html loads for the app, for standalone HTML exports. */
export const PRINT_FONT_LINK =
  '<link rel="preconnect" href="https://fonts.googleapis.com"/>' +
  '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>' +
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?' +
  'family=Carlito:wght@400;700&family=Gelasio:wght@400;600;700&' +
  'family=Inconsolata:wght@400;600;700&display=swap"/>';
