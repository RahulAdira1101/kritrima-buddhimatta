import { useEffect, useRef, useState, useCallback } from 'react';
import { useSimulationStore } from '../store/simulationStore';
import { validateOntologyResult, validateGraphResult } from '../../shared/stageValidation';

const AUTOSAVE_DEBOUNCE_MS = 1500;

type SimulationStatePatch = {
  current_stage?: number;
  max_stage_reached?: number;
  ontology_data?: unknown;
  graph_data?: unknown;
  simulation_data?: unknown;
  simulation_in_progress?: unknown;
  report_data?: unknown;
  interrogate_history?: unknown;
  grounding_level?: 'graph' | 'entities_only' | 'diagnosis_summary' | 'findings_only';
};

async function patchSimulationState(reportId: string, patch: SimulationStatePatch): Promise<void> {
  await fetch(`/api/reports/${encodeURIComponent(reportId)}/simulation-state`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  }).catch(() => {
    // Best-effort: a failed autosave shouldn't interrupt the simulation itself.
    // Local (zustand/localStorage) state still has the latest data, and the
    // next autosave tick will retry with the current snapshot.
  });
}

/**
 * Fetches any server-persisted simulation progress for this report on mount
 * and hydrates the shared simulation store with it, so a returning session
 * (new device, after logout, after a dropped session) resumes exactly where
 * it left off instead of flashing Stage 1 before snapping to the real stage.
 *
 * Returns `hydrated: false` until the fetch settles — callers should hold off
 * rendering stage content until then to avoid a Stage-1 flash.
 */
export function useHydratedSimulationState(reportId: string | undefined): { hydrated: boolean } {
  const hydrateFromServer = useSimulationStore((s) => s.hydrateFromServer);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!reportId) {
      // No report to key persistence off of yet — fall back to whatever the
      // store already has (e.g. from localStorage) without blocking render.
      setHydrated(true);
      return;
    }
    setHydrated(false);
    fetch(`/api/reports/${encodeURIComponent(reportId)}/simulation-state`)
      .then((r) => (r.ok ? r.json() : null))
      .then((run) => {
        if (cancelled) return;
        if (run) {
          // A stage is only "complete" if its saved output is actually valid
          // — not just present. A report saved before this check existed may
          // have `graph_data`/`ontology_data` that resolved but is empty
          // (e.g. the Bladder-exstrophy 0-node case); on load, that now
          // surfaces as "failed" instead of silently re-showing a green
          // checkmark for a stage that never really finished.
          const completedStages: number[] = [];
          const failedStages: number[] = [];

          const ontologyValidity = run.ontology_data ? validateOntologyResult(run.ontology_data) : null;
          if (ontologyValidity?.valid) completedStages.push(1);
          else if (ontologyValidity && !ontologyValidity.valid) failedStages.push(1);

          const graphValidity = run.graph_data ? validateGraphResult(run.graph_data) : null;
          if (graphValidity?.valid) completedStages.push(2);
          else if (graphValidity && !graphValidity.valid) failedStages.push(2);

          if (run.simulation_data) completedStages.push(3);
          if (run.report_data) completedStages.push(4);
          hydrateFromServer({
            // If the report was previously advanced past a stage that turns
            // out to be invalid, don't leave the user parked on a later
            // stage as if nothing were wrong — send them back to the actual
            // failure so it's visible and retryable.
            activeStage: failedStages.length > 0 ? Math.min(...failedStages) : (run.current_stage ?? 1),
            completedStages,
            failedStages,
            ontologyResult: run.ontology_data ?? null,
            graphResult: run.graph_data ?? null,
            simResult: run.simulation_data ?? null,
            simReport: run.report_data ?? null,
            simInProgress: run.simulation_in_progress ?? null,
            interrogateHistory: run.interrogate_history ?? {},
          });
        }
        setHydrated(true);
      })
      .catch(() => {
        // Network/auth failure — proceed with local state rather than blocking
        // the modal forever; the next autosave will re-sync to the server.
        if (!cancelled) setHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, [reportId, hydrateFromServer]);

  return { hydrated };
}

/**
 * Keeps the server copy of this report's simulation progress in sync with the
 * shared store. Frequent, low-stakes changes (in-progress round ticks) are
 * debounced so a fast simulation doesn't fire a PATCH per round. Stage
 * completions are natural checkpoints and should be saved immediately via the
 * returned `saveNow`, bypassing the debounce.
 */
export function useAutosaveSimulationState(reportId: string | undefined) {
  const ontologyResult = useSimulationStore((s) => s.ontologyResult);
  const graphResult = useSimulationStore((s) => s.graphResult);
  const simResult = useSimulationStore((s) => s.simResult);
  const simReport = useSimulationStore((s) => s.simReport);
  const simInProgress = useSimulationStore((s) => s.simInProgress);
  const interrogateHistory = useSimulationStore((s) => s.interrogateHistory);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Always read the live store snapshot rather than closing over the
  // selector values above — `saveNow` is frequently invoked from a
  // `setTimeout`/effect scheduled in the same tick as a state update, and a
  // stale closure would ship the pre-update data instead of what was just set.
  const buildPatch = useCallback((): SimulationStatePatch => {
    const s = useSimulationStore.getState();
    return {
      current_stage: s.activeStage,
      max_stage_reached: Math.max(s.activeStage, ...(s.completedStages.length ? s.completedStages : [1])),
      ontology_data: s.ontologyResult,
      graph_data: s.graphResult,
      simulation_data: s.simResult,
      simulation_in_progress: s.simInProgress,
      report_data: s.simReport,
      interrogate_history: s.interrogateHistory,
      // Mirrors simResult.groundingLevel as its own column so a report list
      // (e.g. Patient History's status join) can know a run was degraded
      // without deserializing simulation_data. Defaults to "graph" until a
      // simulation actually completes, matching the DB column's default.
      grounding_level: s.simResult?.groundingLevel ?? 'graph',
    };
  }, []);

  const lastSavedAtRef = useRef(0);

  const saveNow = useCallback(() => {
    if (!reportId) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    lastSavedAtRef.current = Date.now();
    void patchSimulationState(reportId, buildPatch());
  }, [reportId, buildPatch]);

  // Throttled-with-trailing-edge autosave for the frequently-changing fields
  // (mainly simulation_in_progress during round ticks, and interrogate
  // history): a burst of rapid updates still saves at most once per
  // AUTOSAVE_DEBOUNCE_MS, but a long *continuous* stream of ticks (e.g. an
  // uninterrupted simulation run) keeps checkpointing periodically instead of
  // having its save starved by an ever-resetting trailing debounce.
  useEffect(() => {
    if (!reportId) return;
    const elapsed = Date.now() - lastSavedAtRef.current;
    if (timerRef.current) clearTimeout(timerRef.current);
    if (elapsed >= AUTOSAVE_DEBOUNCE_MS) {
      lastSavedAtRef.current = Date.now();
      void patchSimulationState(reportId, buildPatch());
    } else {
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        lastSavedAtRef.current = Date.now();
        void patchSimulationState(reportId, buildPatch());
      }, AUTOSAVE_DEBOUNCE_MS - elapsed);
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportId, ontologyResult, graphResult, simResult, simReport, simInProgress, interrogateHistory]);

  return { saveNow };
}
