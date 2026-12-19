ALTER TABLE lives ADD COLUMN runtime_engine text NOT NULL DEFAULT 'native'
 CHECK (runtime_engine IN ('native','codex'));
ALTER TABLE harness_runs ADD COLUMN runtime_engine text NOT NULL DEFAULT 'native';
ALTER TABLE harness_runs ADD COLUMN engine_thread uuid;
ALTER TABLE harness_runs ADD COLUMN engine_turn integer;
ALTER TABLE harness_runs ADD COLUMN engine_result text CHECK(engine_result IN ('started','completed','failed','cancelled'));
