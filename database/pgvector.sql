-- =====================================================================
-- pgvector support for RAG (used from Week 08)
-- schema.sql already tries to do this automatically. Run this file by hand
-- if the extension was not available when the schema was created.
-- On Supabase: Database > Extensions > enable "vector", then run this file.
-- =====================================================================
CREATE EXTENSION IF NOT EXISTS vector;
ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS embedding vector(1536);
-- cosine similarity index (text-embedding-3-small has 1536 dimensions)
CREATE INDEX IF NOT EXISTS document_chunks_embedding_idx
  ON document_chunks USING hnsw (embedding vector_cosine_ops);

-- Example retrieval query (top 5 chunks of one document):
--   SELECT chunk_id, page_number, content
--     FROM document_chunks
--    WHERE document_id = $1
--    ORDER BY embedding <=> $2::vector
--    LIMIT 5;
