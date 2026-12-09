-- Disease Simulation Framework progress becomes a database record instead of
-- only living in React state / localStorage, so it survives an unexpected
-- session drop or an ordinary logout.

BEGIN;

CREATE TABLE IF NOT EXISTS simulation_runs (
  id                       TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  report_id                TEXT NOT NULL REFERENCES health_reports(id) ON DELETE CASCADE,
  user_id                  INTEGER NOT NULL REFERENCES users(id),

  current_stage            INTEGER NOT NULL DEFAULT 1,
  max_stage_reached        INTEGER NOT NULL DEFAULT 1,

  ontology_data            JSONB,
  graph_data               JSONB,
  simulation_data          JSONB,
  simulation_in_progress   JSONB,
  report_data              JSONB,
  interrogate_history      JSONB,

  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS simulation_runs_report_id_idx ON simulation_runs(report_id);
CREATE INDEX IF NOT EXISTS simulation_runs_user_id_idx ON simulation_runs(user_id);

COMMIT;
