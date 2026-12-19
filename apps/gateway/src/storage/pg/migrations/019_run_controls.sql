ALTER TABLE harness_runs ADD COLUMN archived boolean NOT NULL DEFAULT false, ADD COLUMN successor uuid;
