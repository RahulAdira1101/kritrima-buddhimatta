/**
 * Stage validity checks for the Disease Simulation pipeline
 * (Ontology Generation → Graph Construction → Simulation Engine → Report
 * Generation).
 *
 * Historically a stage was marked "complete" purely because its API call
 * resolved without throwing. That let a call that legitimately succeeded but
 * returned empty/unusable data (e.g. Graph Construction returning 0 nodes)
 * propagate through the whole pipeline looking like a real result. These
 * checks are the additional "did it actually produce something usable" gate
 * — they do not change what Ontology/Graph/Simulation/Report generation do,
 * only how their output is judged.
 *
 * Shared between client (gates the Continue button / stage status) and
 * server (gates starting a simulation against an empty graph).
 */

export interface StageValidity {
  valid: boolean;
  /** Why it's invalid — shown in the retry UI. Absent when valid. */
  reason?: string;
}

interface OntologyResultLike {
  cell_types?: unknown[];
  molecular_actors?: unknown[];
  environmental_factors?: unknown[];
  motives?: unknown[];
  factual_anchors?: unknown[];
  disease_focus?: string;
  severity_score?: number;
  biological_summary?: string;
}

const ONTOLOGY_CATEGORIES = [
  "cell_types",
  "molecular_actors",
  "environmental_factors",
  "motives",
  "factual_anchors",
] as const;

/** Total granular entities extracted across all five categories. */
export function countOntologyEntities(result: OntologyResultLike | null | undefined): number {
  if (!result) return 0;
  return ONTOLOGY_CATEGORIES.reduce((sum, cat) => sum + (result[cat]?.length ?? 0), 0);
}

/**
 * True when the model came back with a diagnosis-level read (disease focus +
 * narrative) instead of — or in addition to — the granular entity lists.
 * This is real output; it just isn't shaped as a flat entity list, so it
 * can't feed Graph Construction's node/edge builder, but it's still
 * something the rest of the pipeline can use.
 */
export function hasDiagnosisSummary(result: OntologyResultLike | null | undefined): boolean {
  if (!result) return false;
  return !!(result.disease_focus?.trim() || result.biological_summary?.trim());
}

/**
 * Valid if the extraction produced *either* shape of real output: a granular
 * entity list (feeds Graph Construction) or a diagnosis-level summary (does
 * not, but is still usable by Simulation Engine). Only a response with
 * neither is treated as a failed extraction — a different shape than
 * expected is not the same as "extraction failed".
 */
export function validateOntologyResult(result: OntologyResultLike | null | undefined): StageValidity {
  if (!result) {
    return { valid: false, reason: "Ontology extraction did not return a result." };
  }
  if (countOntologyEntities(result) === 0 && !hasDiagnosisSummary(result)) {
    return {
      valid: false,
      reason: "No biological entities or diagnostic summary were extracted from the input — there's nothing here to build from.",
    };
  }
  return { valid: true };
}

/** Valid only if the graph has at least one node (and, since a node with no
 * edges still renders nothing useful for this pipeline's purposes, at least
 * one edge too — the graph exists to show relationships). */
export function validateGraphResult(
  graph: { nodes?: unknown[]; edges?: unknown[] } | null | undefined,
): StageValidity {
  if (!graph || !Array.isArray(graph.nodes) || graph.nodes.length === 0) {
    return {
      valid: false,
      reason: "No nodes to build a graph from — check the Ontology Generation step.",
    };
  }
  if (!Array.isArray(graph.edges) || graph.edges.length === 0) {
    return {
      valid: false,
      reason: "Entities were extracted, but no relationships between them could be generated.",
    };
  }
  return { valid: true };
}

/**
 * What Simulation Engine actually has to work with, in decreasing order of
 * structure. A missing/failed Graph Construction no longer blocks
 * simulation (see GRAPH-CONSTRUCTION-EMPTY-FIX amendment) — instead the run
 * is tagged with the tier it was actually grounded in, so a degraded run is
 * never presented identically to a fully-graphed one.
 */
export type GroundingLevel = "graph" | "entities_only" | "diagnosis_summary" | "findings_only";

export function resolveGroundingLevel(
  ontologyResult: OntologyResultLike | null | undefined,
  graphResult: { nodes?: unknown[]; edges?: unknown[] } | null | undefined,
): GroundingLevel {
  if (validateGraphResult(graphResult).valid) return "graph";
  if (countOntologyEntities(ontologyResult) > 0) return "entities_only";
  if (hasDiagnosisSummary(ontologyResult)) return "diagnosis_summary";
  return "findings_only";
}

export const GROUNDING_LEVEL_DISCLOSURE: Record<Exclude<GroundingLevel, "graph">, string> = {
  entities_only: "No relationship graph was built — this simulation ran from the extracted entities directly, without their connections.",
  diagnosis_summary: "This simulation runs from a single high-level diagnostic finding rather than a detailed entity breakdown.",
  findings_only: "No entities or diagnostic summary were extracted — this simulation ran directly from the report's findings, with less structure than usual. Treat it as a rougher approximation.",
};
