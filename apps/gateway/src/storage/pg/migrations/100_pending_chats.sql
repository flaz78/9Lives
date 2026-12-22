ALTER TABLE chat_history ADD COLUMN IF NOT EXISTS turn_state text;
ALTER TABLE chat_history ADD COLUMN IF NOT EXISTS partial_answer text;
