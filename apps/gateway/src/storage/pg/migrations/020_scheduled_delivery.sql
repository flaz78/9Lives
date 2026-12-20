ALTER TABLE harness_occurrences DROP CONSTRAINT harness_occurrences_state_check;
ALTER TABLE harness_occurrences ADD CONSTRAINT harness_occurrences_state_check
 CHECK (state IN ('active','done','ambiguous','skipped','failed'));
CREATE TABLE scheduled_delivery (
 occurrence_id uuid PRIMARY KEY REFERENCES harness_occurrences(id),
 run_id uuid UNIQUE NOT NULL,
 started_at timestamptz NOT NULL DEFAULT now(),
 accepted_at timestamptz,
 message_id text
);
