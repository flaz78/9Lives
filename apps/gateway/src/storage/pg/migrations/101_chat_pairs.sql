-- Keep question/answer links stable even when one side of another turn is removed.
ALTER TABLE chat_history ADD COLUMN IF NOT EXISTS answer_to bigint REFERENCES chat_history(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS chat_answer_to ON chat_history(answer_to) WHERE answer_to IS NOT NULL;
WITH ordered AS (
  SELECT id,role,lag(id) OVER w AS prior_id,lag(role) OVER w AS prior_role,
         lag(turn_state) OVER w AS prior_state
  FROM chat_history
  WINDOW w AS (PARTITION BY live_id,session_key ORDER BY id)
)
UPDATE chat_history h SET answer_to=o.prior_id FROM ordered o
WHERE h.id=o.id AND o.role='assistant' AND o.prior_role='user' AND o.prior_state IS NULL
  AND h.answer_to IS NULL;
