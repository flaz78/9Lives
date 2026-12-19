CREATE TABLE harness_runs (
 id uuid PRIMARY KEY,
 resumed_from uuid UNIQUE,
 request_hash text,
 owner_hash text NOT NULL,
 session_hash text NOT NULL,
 correlation_id uuid NOT NULL,
 cause_id uuid,
 turn_id uuid NOT NULL,
 state text NOT NULL DEFAULT 'queued' CHECK (state IN
 ('queued','running','paused','completed','cancelled','failed')),
 phase text NOT NULL DEFAULT 'new' CHECK (phase IN
 ('new','model','dispatch','returned','ambiguous','interrupted')),
 invocation uuid,
 seq bigint NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 lease_until timestamptz NOT NULL DEFAULT now()+interval '90 seconds'
);
CREATE UNIQUE INDEX harness_session ON harness_runs(session_hash)
 WHERE state='running' OR phase='ambiguous';
CREATE TABLE harness_events (
 run_id uuid REFERENCES harness_runs(id) ON DELETE CASCADE,
 seq bigint NOT NULL,
 state text NOT NULL,
 phase text NOT NULL,
 invocation uuid,
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(run_id,seq)
);
CREATE FUNCTION harness_record() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO harness_events(run_id,seq,state,phase,invocation)
 VALUES (NEW.id,NEW.seq,NEW.state,NEW.phase,NEW.invocation);
 RETURN NEW;
END $$;
CREATE TRIGGER harness_changed AFTER INSERT OR UPDATE OF seq ON harness_runs
 FOR EACH ROW EXECUTE FUNCTION harness_record();
CREATE TABLE harness_occurrences (
 id uuid PRIMARY KEY,
 job_id text NOT NULL,
 occurrence timestamptz NOT NULL,
 state text NOT NULL CHECK(state IN ('active','done','ambiguous','skipped')),
 lease_until timestamptz NOT NULL DEFAULT now()+interval '90 seconds',
 UNIQUE(job_id, occurrence)
);
CREATE UNIQUE INDEX harness_job_lock ON harness_occurrences(job_id)
 WHERE state IN ('active','ambiguous');
