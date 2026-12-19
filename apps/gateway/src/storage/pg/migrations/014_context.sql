-- Derived data stores references only. Recompute from scoped canonical rows every turn.
CREATE TABLE context_checkpoints (
 source_id bigint PRIMARY KEY REFERENCES chat_history(id) ON DELETE CASCADE,
 version integer NOT NULL,
 selected_ids bigint[] NOT NULL,
 estimated_tokens integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE chat_history ADD COLUMN parent_crew text REFERENCES crews(id) ON DELETE CASCADE;
ALTER TABLE chat_history ADD COLUMN parent_session text;
CREATE INDEX crew_working_history ON chat_history(parent_crew,parent_session) WHERE parent_crew IS NOT NULL;
CREATE FUNCTION clear_crew_derivatives() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM chat_history WHERE parent_crew=OLD.crew_id AND parent_session=OLD.session_key;
 RETURN OLD;
END $$;
CREATE TRIGGER crew_history_removed AFTER DELETE ON crew_chat_history
 FOR EACH ROW EXECUTE FUNCTION clear_crew_derivatives();
