# SarvamGB RAG Support Chatbot — Setup & Operations Guide

SarvamGB's RAG backend answers GoBull support and platform questions strictly from `/knowledge/gobull-knowledge.md` using Supabase `pgvector`, Gemini embeddings (`gemini-embedding-001`), Groq (`openai/gpt-oss-120b`) as primary LLM, and Gemini as fallback.

## 1. Setup Steps

1. **Install Python dependencies** (inside your virtual environment):
   ```bash
   pip install -r requirements.txt
   ```
2. **Create `.env`** from `.env.example` and populate your server-side secrets:
   - `GROQ_API_KEY`
   - `GEMINI_API_KEY`
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`)
3. **Run the Supabase SQL migration**:
   - Open your Supabase **SQL Editor** and run `supabase/migrations/001_sarvam_rag.sql`.
   - This enables `pgvector`, creates `knowledge_chunks`, `unanswered_questions`, `chat_feedback`, and `chat_usage`, enables Row Level Security (RLS), revokes `anon`/`authenticated`/`PUBLIC` table access, and grants `service_role` the required privileges.
4. **Ingest the knowledge base**:
   ```bash
   npm run ingest
   ```
5. **Start the GoBull server**:
   ```bash
   uvicorn app.main:app --port 8000
   ```

## 2. Environment Variables

| Variable | Purpose | Default |
|---|---|---|
| `GROQ_API_KEY` | Primary Groq LLM API key (server-side only) | — |
| `GROQ_MODEL` | Primary answer model | `openai/gpt-oss-120b` |
| `SARVAM_ROUTER_MODEL` | Fast model for query rewrite, routing & injection check | `openai/gpt-oss-20b` |
| `GEMINI_API_KEY` | Gemini API key for embeddings & fallback LLM | — |
| `GEMINI_MODEL` | Fallback LLM model | `gemini-3-flash-preview` |
| `GEMINI_EMBED_MODEL` | Multilingual embedding model | `gemini-embedding-001` |
| `SUPABASE_URL` | Supabase project URL | — |
| `SUPABASE_SERVICE_KEY` | Server-side Supabase secret/service key | — |
| `SARVAM_TOP_K` | Initial `match_chunks` candidates | `6` |
| `SARVAM_KEEP_K` | Max chunks passed to LLM | `4` |
| `SARVAM_MIN_SIMILARITY` | Minimum cosine similarity threshold | `0.65` |
| `SARVAM_MAX_MESSAGE_CHARS` | Max user message length | `1000` |
| `SARVAM_RATE_PER_MIN` / `SARVAM_RATE_PER_DAY` | Per-IP and per-session limits | `20` / `200` |
| `SARVAM_SESSION_DAILY_TOKENS` | Per-session daily token cap | `40000` |
| `SARVAM_GLOBAL_DAILY_TOKENS` / `SARVAM_GLOBAL_DAILY_COST_USD` | Global daily token & cost alert caps | `1000000` / `5.0` |
| `CORS_ORIGINS` | Comma-separated allowed origins (HTTPS required in prod) | `http://localhost:8000,http://127.0.0.1:8000` |

## 3. Editing the Knowledge File

- Edit `knowledge/gobull-knowledge.md` using clear, plain-language facts under sections `## 1.` through `## 9.`.
- Keep each `**Q:** ... **A:** ...` pair together on consecutive lines.
- Any unresolved/internal questions placed under `## UNRESOLVED (not for chatbot)` are automatically ignored by the ingestion script.

## 4. Re-running Ingestion

Whenever `knowledge/gobull-knowledge.md` changes, run:
```bash
npm run ingest
```
Only chunks whose `content_hash` changed are re-embedded; removed sections are deleted from `knowledge_chunks`.

## 5. Running Evaluations

Run the 100-case eval suite (`tests/chatbot-eval.json`):
```bash
npm run eval
```
It prints pass/fail per category (`platform`, `followup`, `general_offtopic`, `injection`, `unanswerable`), overall accuracy, refusal correctness, and average latency.

## 6. Admin Operations

- **Web UI**: Sign in as an `admin` user and open **Admin Panel → Sarvam RAG Ops** (`GET /api/admin/sarvam-rag`) to view daily usage/cost, unanswered questions, and thumbs-down feedback.
- **CLI**:
  ```bash
  python -m app.sarvam_rag.admin_report
  ```

## 7. Deployment

- Set `GOBULL_ENV=production`.
- Set `ADMIN_BOOTSTRAP_KEY` (24+ random characters) and `CORS_ORIGINS` (HTTPS-only GoBull domain, no `*` wildcards).
- Never expose `GROQ_API_KEY`, `GEMINI_API_KEY`, or `SUPABASE_SERVICE_KEY` to the frontend.
- Run a single Uvicorn worker (`uvicorn app.main:app --host 0.0.0.0 --port 8000`) so GoBull's background polling tasks do not duplicate.
