-- GoBull Sarvam RAG Vector Store & Operational Tables
-- Run this migration in Supabase SQL Editor (or via psql against DATABASE_URL).

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS public.knowledge_chunks (
  id TEXT PRIMARY KEY,
  content TEXT NOT NULL,
  embedding vector(768) NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  content_hash TEXT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_embedding_hnsw
  ON public.knowledge_chunks
  USING hnsw (embedding vector_cosine_ops);

CREATE OR REPLACE FUNCTION public.match_chunks (
  query_embedding vector(768),
  match_count INT DEFAULT 6,
  min_similarity FLOAT DEFAULT 0.65
)
RETURNS TABLE (
  id TEXT,
  content TEXT,
  metadata JSONB,
  similarity FLOAT
)
LANGUAGE SQL
STABLE
AS $$
  SELECT
    kc.id,
    kc.content,
    kc.metadata,
    1 - (kc.embedding <=> query_embedding) AS similarity
  FROM public.knowledge_chunks AS kc
  WHERE 1 - (kc.embedding <=> query_embedding) >= min_similarity
  ORDER BY kc.embedding <=> query_embedding
  LIMIT match_count;
$$;

CREATE TABLE IF NOT EXISTS public.unanswered_questions (
  id BIGSERIAL PRIMARY KEY,
  question TEXT NOT NULL,
  rewritten_question TEXT,
  session_id TEXT,
  language TEXT,
  max_similarity DOUBLE PRECISION,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.chat_feedback (
  id BIGSERIAL PRIMARY KEY,
  session_id TEXT,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  helpful BOOLEAN NOT NULL,
  intent TEXT,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.chat_usage (
  id BIGSERIAL PRIMARY KEY,
  day TEXT NOT NULL,
  session_id TEXT,
  provider TEXT,
  model TEXT,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL
);

-- Enable Row Level Security (RLS) on all tables.
-- Only the server-side service_role key bypasses RLS; anon/authenticated roles have no direct access.
ALTER TABLE public.knowledge_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.unanswered_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_usage ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.knowledge_chunks, public.unanswered_questions, public.chat_feedback, public.chat_usage FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.match_chunks(vector, INT, FLOAT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.match_chunks(vector, INT, FLOAT) TO service_role;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.knowledge_chunks TO service_role;
GRANT SELECT, INSERT ON public.unanswered_questions TO service_role;
GRANT SELECT, INSERT ON public.chat_feedback TO service_role;
GRANT SELECT, INSERT ON public.chat_usage TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;
