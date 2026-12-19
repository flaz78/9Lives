CREATE TABLE interop_audit (
 operation_id uuid PRIMARY KEY,
 principal_hash text NOT NULL,
 accepted boolean NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE crew_receipts (
 run_id uuid PRIMARY KEY REFERENCES harness_runs(id) ON DELETE CASCADE,
 receipt jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
