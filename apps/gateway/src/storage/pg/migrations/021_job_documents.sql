CREATE TABLE job_documents (
 job_id text PRIMARY KEY REFERENCES jobs(id) ON DELETE CASCADE,
 source_message bigint REFERENCES chat_history(id) ON DELETE SET NULL,
 ciphertext text NOT NULL
);
