"""Supabase pgvector retrieval and operational logging for Sarvam RAG."""
from __future__ import annotations

import logging
import time
from datetime import datetime, timezone
from typing import Any

import httpx

from .config import SarvamConfig, get_config, supabase_credentials
from .ingest import embed_texts_gemini

log = logging.getLogger(__name__)


def embed_query(text: str, cfg: SarvamConfig | None = None) -> list[float]:
    """Embed a single user/rewritten query using Gemini embedding API."""
    cfg = cfg or get_config()
    vectors = embed_texts_gemini([text], cfg=cfg)
    return vectors[0]


class SupabaseRagStore:
    """Read-only knowledge retrieval + operational logging via Supabase PostgREST."""

    def __init__(self, url: str | None = None, service_key: str | None = None) -> None:
        cfg_url, cfg_key = supabase_credentials()
        self.url = (url or cfg_url).rstrip("/")
        key = (service_key or cfg_key).strip()
        if not self.url or not key:
            raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_KEY are required.")
        self.headers: dict[str, str] = {
            "apikey": key,
            "Content-Type": "application/json",
        }
        if not key.startswith("sb_secret_"):
            self.headers["Authorization"] = f"Bearer {key}"

    def match_chunks(
        self,
        query_embedding: list[float],
        *,
        match_count: int = 6,
        min_similarity: float = 0.65,
        keep_k: int = 4,
    ) -> list[dict[str, Any]]:
        """Call Supabase RPC match_chunks and return the best keep_k chunks."""
        vec_literal = "[" + ",".join(f"{v:.8f}" for v in query_embedding) + "]"
        payload = {
            "query_embedding": vec_literal,
            "match_count": match_count,
            "min_similarity": min_similarity,
        }
        with httpx.Client(timeout=20) as client:
            r = client.post(
                f"{self.url}/rest/v1/rpc/match_chunks",
                headers=self.headers,
                json=payload,
            )
            if r.status_code >= 400:
                log.error("Supabase match_chunks HTTP %s: %s", r.status_code, r.text)
                raise RuntimeError(f"Supabase match_chunks failed (HTTP {r.status_code}): {r.text}")
            rows = r.json() or []
        rows.sort(key=lambda x: float(x.get("similarity") or 0.0), reverse=True)
        return rows[:keep_k]

    def log_unanswered(
        self,
        *,
        question: str,
        rewritten_question: str,
        session_id: str,
        language: str,
        max_similarity: float | None = None,
    ) -> None:
        """Log an unanswered question (already PII-masked) to unanswered_questions."""
        row = {
            "question": question[:1000],
            "rewritten_question": rewritten_question[:1000],
            "session_id": session_id[:120],
            "language": language[:40],
            "max_similarity": max_similarity,
            "created_at": int(time.time()),
        }
        try:
            with httpx.Client(timeout=10) as client:
                r = client.post(
                    f"{self.url}/rest/v1/unanswered_questions",
                    headers={**self.headers, "Prefer": "return=minimal"},
                    json=row,
                )
                if r.status_code >= 400:
                    log.warning("Failed to log unanswered question (HTTP %s): %s", r.status_code, r.text)
        except Exception as exc:
            log.warning("Failed to log unanswered question: %s", exc)

    def get_daily_usage_totals(self, session_id: str) -> dict[str, float]:
        """Return today's UTC token/cost totals for this session and globally."""
        day = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        totals = {"session_tokens": 0.0, "global_tokens": 0.0, "global_cost_usd": 0.0}
        try:
            with httpx.Client(timeout=10) as client:
                r = client.get(
                    f"{self.url}/rest/v1/chat_usage",
                    headers=self.headers,
                    params={
                        "select": "session_id,prompt_tokens,completion_tokens,estimated_cost_usd",
                        "day": f"eq.{day}",
                    },
                )
                if r.status_code >= 400:
                    log.warning("Failed to read daily usage (HTTP %s)", r.status_code)
                    return totals
                for row in r.json() or []:
                    toks = float((row.get("prompt_tokens") or 0) + (row.get("completion_tokens") or 0))
                    cost = float(row.get("estimated_cost_usd") or 0.0)
                    totals["global_tokens"] += toks
                    totals["global_cost_usd"] += cost
                    if str(row.get("session_id") or "") == session_id:
                        totals["session_tokens"] += toks
        except Exception as exc:
            log.warning("Failed to query daily usage: %s", type(exc).__name__)
        return totals

    def log_usage(
        self,
        *,
        session_id: str,
        provider: str,
        model: str,
        prompt_tokens: int,
        completion_tokens: int,
        estimated_cost_usd: float,
    ) -> None:
        """Log token & cost usage to chat_usage."""
        day = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        row = {
            "day": day,
            "session_id": session_id[:120],
            "provider": provider[:40],
            "model": model[:80],
            "prompt_tokens": max(0, int(prompt_tokens)),
            "completion_tokens": max(0, int(completion_tokens)),
            "estimated_cost_usd": max(0.0, float(estimated_cost_usd)),
            "created_at": int(time.time()),
        }
        try:
            with httpx.Client(timeout=10) as client:
                r = client.post(
                    f"{self.url}/rest/v1/chat_usage",
                    headers={**self.headers, "Prefer": "return=minimal"},
                    json=row,
                )
                if r.status_code >= 400:
                    log.warning("Failed to log chat usage (HTTP %s): %s", r.status_code, r.text)
        except Exception as exc:
            log.warning("Failed to log chat usage: %s", exc)

    def log_feedback(
        self,
        *,
        session_id: str,
        question: str,
        answer: str,
        helpful: bool,
        intent: str | None = None,
    ) -> None:
        """Store thumbs up/down feedback in chat_feedback."""
        row = {
            "session_id": session_id[:120],
            "question": question[:1000],
            "answer": answer[:4000],
            "helpful": bool(helpful),
            "intent": (intent or "")[:40],
            "created_at": int(time.time()),
        }
        with httpx.Client(timeout=10) as client:
            r = client.post(
                f"{self.url}/rest/v1/chat_feedback",
                headers={**self.headers, "Prefer": "return=minimal"},
                json=row,
            )
            if r.status_code >= 400:
                raise RuntimeError(f"Failed to store feedback (HTTP {r.status_code}): {r.text}")

    def get_admin_ops_summary(self, limit: int = 30) -> dict[str, Any]:
        """Fetch unanswered questions, thumbs-down feedback, and daily usage/cost for admins."""
        with httpx.Client(timeout=15) as client:
            r_unans = client.get(
                f"{self.url}/rest/v1/unanswered_questions",
                headers=self.headers,
                params={
                    "select": "id,question,rewritten_question,language,max_similarity,created_at",
                    "order": "created_at.desc",
                    "limit": str(limit),
                },
            )
            r_unans.raise_for_status()

            r_down = client.get(
                f"{self.url}/rest/v1/chat_feedback",
                headers=self.headers,
                params={
                    "select": "id,question,answer,intent,created_at",
                    "helpful": "eq.false",
                    "order": "created_at.desc",
                    "limit": str(limit),
                },
            )
            r_down.raise_for_status()

            r_usage = client.get(
                f"{self.url}/rest/v1/chat_usage",
                headers=self.headers,
                params={
                    "select": "day,provider,model,prompt_tokens,completion_tokens,estimated_cost_usd",
                    "order": "day.desc",
                    "limit": "1000",
                },
            )
            r_usage.raise_for_status()

        by_day: dict[str, dict[str, Any]] = {}
        for row in r_usage.json() or []:
            d = str(row.get("day") or "unknown")
            entry = by_day.setdefault(
                d,
                {"day": d, "requests": 0, "prompt_tokens": 0, "completion_tokens": 0, "estimated_cost_usd": 0.0},
            )
            entry["requests"] += 1
            entry["prompt_tokens"] += int(row.get("prompt_tokens") or 0)
            entry["completion_tokens"] += int(row.get("completion_tokens") or 0)
            entry["estimated_cost_usd"] += float(row.get("estimated_cost_usd") or 0.0)

        daily_usage = sorted(by_day.values(), key=lambda x: x["day"], reverse=True)
        for item in daily_usage:
            item["estimated_cost_usd"] = round(item["estimated_cost_usd"], 6)

        return {
            "unanswered_questions": r_unans.json() or [],
            "thumbs_down": r_down.json() or [],
            "daily_usage": daily_usage,
        }
