CREATE TABLE harness_approvals (
 nonce uuid PRIMARY KEY,
 run_id uuid NOT NULL REFERENCES harness_runs(id) ON DELETE CASCADE,
 invocation uuid UNIQUE NOT NULL,
 principal_hash text NOT NULL,
 scope_hash text NOT NULL,
 tool text NOT NULL,
 args_hash text NOT NULL,
 policy_hash text NOT NULL,
 status text NOT NULL CHECK(status IN ('pending','approved','denied','expired','used')),
 requested_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '2 minutes',
 decided_at timestamptz,
 used_at timestamptz
);
CREATE INDEX harness_pending ON harness_approvals(expires_at) WHERE status IN ('pending','approved');
