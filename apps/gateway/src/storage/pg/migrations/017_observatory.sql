ALTER TABLE harness_runs ADD COLUMN live_ref text;
ALTER TABLE harness_runs ADD COLUMN crew_ref text;
ALTER TABLE harness_runs ADD COLUMN provider text;
ALTER TABLE harness_runs ADD COLUMN estimated integer NOT NULL DEFAULT 0;
ALTER TABLE harness_runs ADD COLUMN budget integer;
ALTER TABLE harness_runs ADD COLUMN measured_tokens integer;
ALTER TABLE harness_runs ADD COLUMN failures text;
ALTER TABLE harness_runs ADD COLUMN requests integer NOT NULL DEFAULT 0;
CREATE INDEX harness_recent ON harness_runs(created_at DESC);
CREATE INDEX harness_approval_run ON harness_approvals(run_id);
CREATE TABLE harness_tools (
 invocation uuid PRIMARY KEY,
 run_id uuid NOT NULL REFERENCES harness_runs(id) ON DELETE CASCADE,
 tool text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
