export interface OntologyEntity {
  name: string;
  category: string;
  role: string;
  confidence: number;
  source_quote: string;
  subcategory?: string;
}

export interface OntologyResult {
  cell_types: OntologyEntity[];
  molecular_actors: OntologyEntity[];
  environmental_factors: OntologyEntity[];
  motives: OntologyEntity[];
  factual_anchors: OntologyEntity[];
  disease_focus?: string;
  severity_score?: number;
  biological_summary?: string;
}

export type EdgeType = 'activates' | 'inhibits' | 'proximity' | 'mutates_into' | 'signals';

export interface GraphNode {
  id: string;
  category: string;
  subcategory?: string;
  role: string;
  importance: number;
  x?: number;
  y?: number;
  [k: string]: unknown;
}

export interface GraphEdge {
  source: string | GraphNode;
  target: string | GraphNode;
  type: EdgeType;
  strength: number;
  description: string;
  [k: string]: unknown;
}

export interface GraphResult {
  nodes: GraphNode[];
  edges: GraphEdge[];
  communities: Array<{ label: string; nodes: string[] }>;
  graph_summary?: string;
}

export interface PopPoint {
  round: number;
  healthy: number;
  diseased: number;
  immune: number;
  mutating: number;
}

export interface KeyEvt {
  round: number;
  text: string;
}

export interface SimResult {
  population: PopPoint[];
  keyEvents: KeyEvt[];
  channelNames: string[];
  /** Round numbers estimated deterministically after the model failed. */
  degradedRounds?: number[];
  /** Total rounds in this simulation run — sourced from the server config. */
  totalRounds: number;
  /** What this run was actually grounded in — "graph" unless Graph
   * Construction (and/or Ontology Generation) came back empty. See
   * shared/stageValidation.ts. Optional so older persisted runs (predating
   * this field) fall back to "graph" wherever it's read, matching the
   * database column's default. */
  groundingLevel?: 'graph' | 'entities_only' | 'diagnosis_summary' | 'findings_only';
}

export interface ReportTurningPoint {
  round: number;
  title: string;
  biological_explanation: string;
  intervention: string;
}

export interface ReportRiskItem {
  label: string;
  probability: number;
  confidence: number;
}

export interface ReportTreatment {
  rank: number;
  name: string;
  rationale: string;
  predicted_impact: string;
  evidence_level: string;
}

export interface ReportConfidenceSignal {
  finding: string;
  stability: 'stable' | 'variable';
  assumption?: string;
}

export interface SimReport {
  executive_summary: string;
  turning_points: ReportTurningPoint[];
  risk_assessment: ReportRiskItem[];
  treatment_recommendations: ReportTreatment[];
  confidence_signals: ReportConfidenceSignal[];
  parallel_runs_note?: string;
}

export interface SimAgent {
  id: string;
  name: string;
  role: string;
  category: string;
  subcategory?: string;
  isReportAgent?: boolean;
}

export interface ChatMsg {
  id: string;
  role: 'user' | 'agent';
  content: string;
}
