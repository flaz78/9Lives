CREATE TABLE scheduler_preferences (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    zone text NOT NULL DEFAULT 'auto'
);
INSERT INTO scheduler_preferences DEFAULT VALUES;
ALTER TABLE jobs ADD COLUMN report_cron text;
ALTER TABLE jobs ADD COLUMN telegram_pin text;
ALTER TABLE harness_occurrences ADD COLUMN wall_slot text;
ALTER TABLE harness_occurrences ADD COLUMN failure_reason text;
CREATE UNIQUE INDEX scheduled_local_slot ON harness_occurrences(job_id,wall_slot) WHERE wall_slot IS NOT NULL;
CREATE INDEX scheduled_latest ON harness_occurrences(job_id,occurrence DESC);
