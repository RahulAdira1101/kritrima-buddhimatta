// Single source of truth for plain-language severity copy across the report
// view (finding cards, summary tiles, patient history). Presentation only —
// this never decides severity, it only maps the existing status/band values
// (still computed by server/lib/severity.ts and severityCalculator.ts) onto
// calm, non-alarming labels. See attached_assets/CLINICAL-CALM-UI-REDESIGN.

/** Legacy 3-value status from the report pipeline (unchanged). */
export type LegacyStatus = 'critical' | 'warning' | 'normal';

/** Plain-language label for the legacy 3-value status. */
export const STATUS_LABEL: Record<LegacyStatus, string> = {
  critical: 'Care needed soon',
  warning: 'Worth discussing',
  normal: 'Normal',
};

/** Short summary-tile label (kept distinct from STATUS_LABEL's fuller phrasing
 * where a tighter word fits better in a small filter chip). */
export const STATUS_LABEL_SHORT: Record<LegacyStatus, string> = {
  critical: 'Care needed soon',
  warning: 'Worth discussing',
  normal: 'Normal',
};
