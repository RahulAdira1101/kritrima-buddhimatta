// Universal Visualisation System — shared types.
// See attached_assets/UNIVERSAL-VIZ-SYSTEM_1787465850242.md.
//
// GUARDRAIL: this file only describes shapes for PRESENTATION. Nothing here
// computes severity — every `band` a Marker carries is copied verbatim from
// the `band`/`status` the server's severity engine already assigned
// (server/lib/severity.ts via server/analyze.ts). Renderers must never
// re-derive urgency from a raw value themselves.
import type { Finding } from '../LandingPage';
import type { SeverityBand } from '../findings/FindingCard';

export type DataShape =
  | 'morphology'
  | 'range_scalar'
  | 'composition'
  | 'ratio_pair'
  | 'categorical'
  | 'density_count'
  | 'anatomical';

/**
 * One finding, reshaped into the typed form the shape renderers need.
 * `sourceFinding` keeps the original around so callers can still wire up the
 * existing "what is this?" explainer / cause popover / full detail expand —
 * this presentation layer is purely additive on top of that, never a
 * replacement for it.
 */
export interface Marker {
  /** Canonical key used to match this marker against PANEL_REGISTRY rows. */
  key: string;
  id: string;
  label: string;
  /** Present when the finding parsed to a plain number; absent for
   * descriptive/categorical findings (e.g. imaging text). */
  value?: number;
  /** Raw value text as printed in the report — always available. */
  rawValue: string;
  rawRange: string;
  unit?: string;
  refLow?: number;
  refHigh?: number;
  band: SeverityBand;
  status: Finding['status'];
  sourceFinding: Finding;
}

export interface PanelDefinition {
  key: string;
  title: string;
  subtitle?: string;
  shape: DataShape;
  /** Marker keys this panel needs. If a `required` one is missing, the panel degrades. */
  markers: { key: string; required?: boolean }[];
  /** Shape-specific settings — the only place per-panel tuning lives. */
  options?: Record<string, unknown>;
}

export interface ShapeProps {
  definition: PanelDefinition;
  markers: Marker[];
  /** Renders the existing "what is this? / why did this happen?" controls for
   * one marker's original finding — supplied by ResultsPage so shape
   * components stay presentation-only and never own interaction state. */
  renderActions: (finding: Finding) => React.ReactNode;
  /** Renders the "Show More / Show Less" toggle button for one finding.
   * Only the categorical shape uses this (it's the one shape that carries the
   * full precautions/diet/risks/outlook detail directly on its card, exactly
   * like the numeric findings do in the Detailed Analysis list). */
  renderToggle?: (finding: Finding) => React.ReactNode;
  /** Renders the expanded precautions/diet/risks/outlook block for one
   * finding, or null while collapsed. Pairs with `renderToggle`. */
  renderExpanded?: (finding: Finding) => React.ReactNode;
}
