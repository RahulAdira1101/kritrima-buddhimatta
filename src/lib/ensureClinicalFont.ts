/**
 * Historically this loaded Inter — the old post-login typeface — on demand for
 * the one clinical component that can appear on a public landing route (the
 * identity mismatch dialog).
 *
 * Since the KT AI Health brand system landed, every route renders the same
 * three faces (Georgia / Calibri / Consolas, with Gelasio / Carlito /
 * Inconsolata as substitutes) and index.html loads them for the whole app, so
 * there is nothing left to fetch on demand. The function is kept as a no-op
 * hook: if a clinical-only face is ever reintroduced, this is where the
 * on-demand request belongs, and the call sites do not need to change.
 */
export function ensureClinicalFont(): void {
  /* no-op — brand faces are loaded globally from index.html */
}
