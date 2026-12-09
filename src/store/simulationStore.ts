import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type {
  OntologyResult, GraphResult, SimResult, SimReport, ChatMsg,
} from '../types/simulation';

// Round-by-round snapshot of an unfinished Stage 3 run, checkpointed so a
// session drop mid-simulation resumes from the last completed round instead
// of restarting (and re-billing already-generated rounds). Cleared once the
// run finishes into `simResult`.
export interface SimInProgress {
  round: number;
  population: SimResult['population'];
  channelMsgs: Record<string, any[]>;
  keyEvents: SimResult['keyEvents'];
  degradedRounds: number[];
  channels: any[];
  totalRounds: number;
  /** Carried through resume so a graph-less run's disclosure survives a checkpoint reload mid-simulation. */
  groundingLevel?: SimResult['groundingLevel'];
}

interface SimulationState {
  activeStage: number;
  completedStages: number[];
  /** Stages that ran without throwing but produced invalid/empty output —
   * rendered as a distinct "failed" state, never silently upgraded to
   * "complete". See shared/stageValidation.ts. */
  failedStages: number[];
  ontologyResult: OntologyResult | null;
  graphResult: GraphResult | null;
  simResult: SimResult | null;
  simReport: SimReport | null;
  simInProgress: SimInProgress | null;
  interrogateHistory: Record<string, ChatMsg[]>;
  inputText: string;
  diseaseFilter: string;
  setActiveStage: (n: number) => void;
  setCompletedStages: (stages: number[] | ((prev: number[]) => number[])) => void;
  setFailedStages: (stages: number[] | ((prev: number[]) => number[])) => void;
  setOntologyResult: (r: OntologyResult | null) => void;
  setGraphResult: (r: GraphResult | null) => void;
  setSimResult: (r: SimResult | null) => void;
  setSimReport: (r: SimReport | null) => void;
  setSimInProgress: (r: SimInProgress | null) => void;
  setInterrogateHistory: (h: Record<string, ChatMsg[]> | ((prev: Record<string, ChatMsg[]>) => Record<string, ChatMsg[]>)) => void;
  setInputText: (t: string) => void;
  setDiseaseFilter: (f: string) => void;
  resetSimulation: () => void;
  /** Overwrite persisted fields with a server-hydrated snapshot (e.g. on modal open). */
  hydrateFromServer: (snapshot: Partial<Pick<SimulationState,
    'activeStage' | 'completedStages' | 'failedStages' | 'ontologyResult' | 'graphResult' | 'simResult' | 'simReport' | 'simInProgress' | 'interrogateHistory'
  >>) => void;
}

const initialState = {
  activeStage: 1,
  completedStages: [] as number[],
  failedStages: [] as number[],
  ontologyResult: null,
  graphResult: null,
  simResult: null,
  simReport: null,
  simInProgress: null,
  interrogateHistory: {} as Record<string, ChatMsg[]>,
  inputText: '',
  diseaseFilter: 'auto',
};

export const useSimulationStore = create<SimulationState>()(
  persist(
    (set) => ({
      ...initialState,
      setActiveStage: (n) => set({ activeStage: n }),
      setCompletedStages: (stages) =>
        set((state) => ({
          completedStages:
            typeof stages === 'function' ? stages(state.completedStages) : stages,
        })),
      setFailedStages: (stages) =>
        set((state) => ({
          failedStages:
            typeof stages === 'function' ? stages(state.failedStages) : stages,
        })),
      setOntologyResult: (r) => set({ ontologyResult: r }),
      setGraphResult: (r) => set({ graphResult: r }),
      setSimResult: (r) => set({ simResult: r, simInProgress: null }),
      setSimReport: (r) => set({ simReport: r }),
      setSimInProgress: (r) => set({ simInProgress: r }),
      setInterrogateHistory: (h) =>
        set((state) => ({
          interrogateHistory: typeof h === 'function' ? h(state.interrogateHistory) : h,
        })),
      setInputText: (t) => set({ inputText: t }),
      setDiseaseFilter: (f) => set({ diseaseFilter: f }),
      resetSimulation: () =>
        set({
          inputText: '',
          diseaseFilter: '',
          activeStage: 1,
          completedStages: [],
          failedStages: [],
          ontologyResult: null,
          graphResult: null,
          simResult: null,
          simReport: null,
          simInProgress: null,
          interrogateHistory: {},
        }),
      hydrateFromServer: (snapshot) => set((state) => ({ ...state, ...snapshot })),
    }),
    {
      name: 'kb-disease-sim-v1',
      storage: createJSONStorage(() => sessionStorage),
      partialize: (s) => ({
        activeStage: s.activeStage,
        completedStages: s.completedStages,
        failedStages: s.failedStages,
        ontologyResult: s.ontologyResult,
        graphResult: s.graphResult,
        simResult: s.simResult,
        simReport: s.simReport,
        simInProgress: s.simInProgress,
        interrogateHistory: s.interrogateHistory,
        diseaseFilter: s.diseaseFilter,
      }),
    },
  ),
);
