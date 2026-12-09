// Read-aloud narration — Disease Simulation Framework. Each of the 5 stage
// tabs (Ontology/Graph/Simulation/Report/Interrogate) has a fundamentally
// different UI and workflow, so this is NOT a "read the content aloud"
// script like the report/diet-chart ones. Every stage's narration leads
// with the concrete action the user needs to take on that screen, then
// (if results already exist) a short summary of what was produced.
import type { NarrationSegment } from './scriptBuilder';
import type { OntologyResult, GraphResult, SimResult, SimReport } from '../types/simulation';

export interface SimulationNarrationContext {
  activeStage: number;
  ontologyResult: OntologyResult | null;
  graphResult: GraphResult | null;
  simResult: SimResult | null;
  simReport: SimReport | null;
}

function seg(id: string, title: string, text: string): NarrationSegment {
  return { findingId: id, title, text };
}

const ONTOLOGY_KEYS = ['cell_types', 'molecular_actors', 'environmental_factors', 'motives', 'factual_anchors'] as const;

export function buildSimulationStageScript(ctx: SimulationNarrationContext): NarrationSegment[] {
  switch (ctx.activeStage) {
    case 1: {
      const segments = [seg(
        'sim-stage1-action',
        'Ontology Generation — what to do',
        "You're on the Ontology Generation tab. Paste your medical report text into the Raw Input box on the left, or click one of the sample reports in the top right. You can also choose a disease focus from the dropdown. Then click Start Extraction to pull out the biological entities. Once entities appear on the right, review them and click Continue to move on to Graph Construction.",
      )];
      if (ctx.ontologyResult) {
        const total = ONTOLOGY_KEYS.reduce((sum, k) => sum + (ctx.ontologyResult?.[k]?.length || 0), 0);
        segments.push(seg(
          'sim-stage1-content',
          'What was found',
          `${total} biological entities have been extracted so far.${ctx.ontologyResult.biological_summary ? ' ' + ctx.ontologyResult.biological_summary : ''}`,
        ));
      }
      return segments;
    }
    case 2: {
      const segments = [seg(
        'sim-stage2-action',
        'Graph Construction — what to do',
        "You're on the Graph Construction tab. This stage automatically maps how the extracted entities relate to one another. It starts building as soon as you arrive — just wait for it to finish, review the node, edge, and community counts, then click Continue to Parallel Simulation when you're ready.",
      )];
      if (ctx.graphResult) {
        segments.push(seg(
          'sim-stage2-content',
          'What was found',
          `The graph has ${ctx.graphResult.nodes.length} nodes, ${ctx.graphResult.edges.length} edges, and ${ctx.graphResult.communities.length} communities.${ctx.graphResult.graph_summary ? ' ' + ctx.graphResult.graph_summary : ''}`,
        ));
      }
      return segments;
    }
    case 3: {
      const segments = [seg(
        'sim-stage3-action',
        'Simulation Engine — what to do',
        "You're on the Simulation Engine tab. Press the play button to run the disease progression simulation round by round — you can adjust the speed with the controls provided. Watch the population chart and channel messages update live. Once the simulation reaches its final round, click Continue to Report Generation.",
      )];
      if (ctx.simResult) {
        const last = ctx.simResult.population[ctx.simResult.population.length - 1];
        segments.push(seg(
          'sim-stage3-content',
          'What happened',
          `The simulation has run for ${ctx.simResult.totalRounds} rounds.` +
            (last ? ` The latest round recorded ${last.healthy} healthy, ${last.diseased} diseased, ${last.immune} immune, and ${last.mutating} mutating cell counts.` : ''),
        ));
      }
      return segments;
    }
    case 4: {
      const segments = [seg(
        'sim-stage4-action',
        'Report Generation — what to do',
        "You're on the Report Generation tab. Click Generate Report to have the AI synthesize the simulation into a clinical report covering turning points, risks, and treatment recommendations. Once it's ready, read through the report, then click Continue to Interrogate AI.",
      )];
      if (ctx.simReport) {
        segments.push(seg('sim-stage4-content', 'Report summary', ctx.simReport.executive_summary));
      }
      return segments;
    }
    case 5: {
      return [seg(
        'sim-stage5-action',
        'Interrogate AI — what to do',
        "You're on the Interrogate AI tab, the final stage. Type a question about the disease model into the chat box at the bottom of the screen, or ask what would happen if you tested a specific intervention, then press send to get an AI-generated answer grounded in this simulation.",
      )];
    }
    default:
      return [];
  }
}
