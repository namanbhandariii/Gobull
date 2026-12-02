"""End-to-end Sarvam RAG chat pipeline (Steps 1-7)."""
from __future__ import annotations

import json
import logging
import time
from dataclasses import dataclass, field
from typing import Any, Iterator

from .config import SYSTEM_PROMPT, SarvamConfig, get_config
from .guards import is_suspicious_for_llm_check, mask_pii, run_input_guards, run_output_guards
from .llm import check_llm_injection, generate_answer, rewrite_query, route_intent
from .retriever import SupabaseRagStore, embed_query

log = logging.getLogger(__name__)

SUPPORT_CONTACT_TEXT = "gobullinfo@gmail.com (support responds within 24–48 hours)"


class ChatHttpError(Exception):
    """Raised when input guards reject a request with a specific HTTP status (400/429)."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


@dataclass
class ChatResult:
    answer: str
    intent: str
    sources: list[str] = field(default_factory=list)
    confidence: float = 0.0
    language: str = "English"
    rewritten_question: str = ""
    provider: str = "pipeline"
    model: str = ""
    latency_ms: int = 0


def _canned_reply(intent: str, language: str) -> str:
    lang = language.lower()
    if intent == "greeting":
        if lang == "hindi":
            return "नमस्ते! मैं SarvamGB हूँ, GoBull का असिस्टेंट। मैं GoBull के फीचर्स, पेपर ट्रेडिंग, प्लान और सपोर्ट से जुड़े सवालों में आपकी मदद कर सकता हूँ।"
        if lang == "hinglish":
            return "Namaste! Main SarvamGB hoon, GoBull ka assistant. Aap mujhse GoBull ke features, paper trading, plans ya support ke baare mein pooch sakte hain."
        return "Hello! I'm SarvamGB, GoBull's assistant. How can I help you with GoBull's paper trading features, plans, or support today?"

    if intent == "out_of_scope":
        if lang == "hindi":
            return (
                "मैं केवल GoBull प्लेटफॉर्म, पेपर ट्रेडिंग फीचर्स, बैकटेस्टिंग, रिस्क लिमिट्स, प्लान और सपोर्ट से जुड़े सवालों में मदद कर सकता हूँ। "
                "व्यक्तिगत निवेश या स्टॉक टिप्स नहीं दी जाती हैं।"
            )
        return (
            "I can help with GoBull platform features, paper trading, Market Academy, Strategy Backtest Pro, "
            "My Risk Limits, plans, and support—or general trading education concepts. "
            "I don't provide personalized investment advice or unrelated off-topic answers."
        )

    # unsafe
    return "I can't help with that request. I'm here to assist with GoBull platform questions and general trading education."


def _unsure_reply(language: str) -> str:
    if language.lower() == "hindi":
        return (
            f"मुझे इस बारे में पक्की जानकारी नहीं है। कृपया हमारी सपोर्ट टीम से {SUPPORT_CONTACT_TEXT} पर संपर्क करें।"
        )
    return (
        "I'm not sure about that based on GoBull's knowledge base. "
        f"Please contact GoBull support at {SUPPORT_CONTACT_TEXT}."
    )


def _estimate_cost_usd(provider: str, prompt_tokens: int, completion_tokens: int) -> float:
    # Conservative token-based estimate for operational tracking
    if provider == "groq":
        return (prompt_tokens * 0.15 + completion_tokens * 0.60) / 1_000_000.0
    return (prompt_tokens * 0.10 + completion_tokens * 0.40) / 1_000_000.0


def run_chat_pipeline(
    *,
    message: str,
    session_id: str,
    history: list[dict[str, str]] | None = None,
    client_ip: str = "unknown",
    cfg: SarvamConfig | None = None,
    store: SupabaseRagStore | None = None,
) -> ChatResult:
    """Execute the 7-step Sarvam RAG pipeline in strict order."""
    t0 = time.perf_counter()
    cfg = cfg or get_config()
    clean_history = (history or [])[-cfg.max_history_turns :]

    # 1. INPUT GUARDS
    guard = run_input_guards(message, client_ip=client_ip, session_id=session_id, cfg=cfg)
    if not guard.allowed:
        if guard.http_status in (400, 429):
            raise ChatHttpError(guard.http_status, guard.blocked_reason)
        return ChatResult(
            answer=guard.blocked_reason,
            intent=guard.intent_override or "unsafe",
            sources=[],
            confidence=1.0,
            rewritten_question=guard.masked_message,
            latency_ms=int((time.perf_counter() - t0) * 1000),
        )

    safe_user_msg = guard.sanitized_message
    masked_user_msg = guard.masked_message

    if is_suspicious_for_llm_check(masked_user_msg) and check_llm_injection(masked_user_msg, cfg):
        return ChatResult(
            answer="I can only help with GoBull platform questions and general trading education.",
            intent="unsafe",
            sources=[],
            confidence=1.0,
            rewritten_question=masked_user_msg,
            latency_ms=int((time.perf_counter() - t0) * 1000),
        )

    # Mask PII in history before sending to LLM
    masked_history = [
        {"role": t.get("role", "user"), "content": mask_pii(str(t.get("content", "")))[: cfg.max_message_chars]}
        for t in clean_history
    ]

    # 2. QUERY REWRITE
    rewritten = rewrite_query(masked_user_msg, masked_history, cfg) if masked_history else masked_user_msg

    # 3. ROUTER
    routed = route_intent(rewritten, cfg)
    intent = routed["intent"]
    language = routed["language"]

    if intent in ("greeting", "out_of_scope", "unsafe"):
        reply = run_output_guards(_canned_reply(intent, language), intent=intent, context="")
        return ChatResult(
            answer=reply,
            intent=intent,
            sources=[],
            confidence=1.0,
            language=language,
            rewritten_question=rewritten,
            latency_ms=int((time.perf_counter() - t0) * 1000),
        )

    rag_store = store or SupabaseRagStore()

    # Daily token & cost cap check
    usage = rag_store.get_daily_usage_totals(session_id)
    if usage["session_tokens"] >= cfg.session_daily_token_cap:
        raise ChatHttpError(429, "Daily token limit reached for this session. Please try again tomorrow.")
    if usage["global_tokens"] >= cfg.global_daily_token_cap or usage["global_cost_usd"] >= cfg.global_daily_cost_cap_usd:
        log.error(
            "ALERT: Sarvam global daily cap reached (tokens=%.0f, cost_usd=%.4f).",
            usage["global_tokens"],
            usage["global_cost_usd"],
        )
        raise ChatHttpError(429, "SarvamGB assistant has reached its daily capacity limit. Please try again later.")

    if intent == "general":
        # 6. GENERATE (general educational answer, no GoBull claims)
        llm_res = generate_answer(
            system_prompt=SYSTEM_PROMPT,
            context="",
            user_message=masked_user_msg,
            history=masked_history,
            intent="general",
            language=language,
            cfg=cfg,
        )
        rag_store.log_usage(
            session_id=session_id,
            provider=llm_res.provider,
            model=llm_res.model,
            prompt_tokens=llm_res.prompt_tokens,
            completion_tokens=llm_res.completion_tokens,
            estimated_cost_usd=_estimate_cost_usd(llm_res.provider, llm_res.prompt_tokens, llm_res.completion_tokens),
        )
        # 7. OUTPUT GUARDS
        final_answer = run_output_guards(llm_res.text, intent="general", context="")
        return ChatResult(
            answer=final_answer,
            intent="general",
            sources=[],
            confidence=0.8,
            language=language,
            rewritten_question=rewritten,
            provider=llm_res.provider,
            model=llm_res.model,
            latency_ms=int((time.perf_counter() - t0) * 1000),
        )

    # 4. RAG FLOW (intent == "platform")
    q_vec = embed_query(rewritten, cfg)
    chunks = rag_store.match_chunks(
        q_vec,
        match_count=cfg.top_k,
        min_similarity=cfg.min_similarity,
        keep_k=cfg.keep_k,
    )

    # 5. NO CHUNK PASSES THRESHOLD
    if not chunks:
        rag_store.log_unanswered(
            question=masked_user_msg,
            rewritten_question=rewritten,
            session_id=session_id,
            language=language,
            max_similarity=0.0,
        )
        unsure = _unsure_reply(language)
        return ChatResult(
            answer=unsure,
            intent="platform",
            sources=[],
            confidence=0.0,
            language=language,
            rewritten_question=rewritten,
            latency_ms=int((time.perf_counter() - t0) * 1000),
        )

    context_blocks: list[str] = []
    sources: list[str] = []
    for ch in chunks:
        meta = ch.get("metadata") or {}
        sec = str(meta.get("section_title") or ch.get("id") or "GoBull Knowledge Base")
        if sec not in sources:
            sources.append(sec)
        context_blocks.append(f"[{sec}]\n{ch.get('content', '')}")

    context_str = "\n\n---\n\n".join(context_blocks)
    confidence = round(float(chunks[0].get("similarity") or 0.0), 4)

    # 6. GENERATE
    llm_res = generate_answer(
        system_prompt=SYSTEM_PROMPT,
        context=context_str,
        user_message=masked_user_msg,
        history=masked_history,
        intent="platform",
        language=language,
        cfg=cfg,
    )
    rag_store.log_usage(
        session_id=session_id,
        provider=llm_res.provider,
        model=llm_res.model,
        prompt_tokens=llm_res.prompt_tokens,
        completion_tokens=llm_res.completion_tokens,
        estimated_cost_usd=_estimate_cost_usd(llm_res.provider, llm_res.prompt_tokens, llm_res.completion_tokens),
    )

    # 7. OUTPUT GUARDS
    final_answer = run_output_guards(llm_res.text, intent="platform", context=context_str)
    return ChatResult(
        answer=final_answer,
        intent="platform",
        sources=sources,
        confidence=confidence,
        language=language,
        rewritten_question=rewritten,
        provider=llm_res.provider,
        model=llm_res.model,
        latency_ms=int((time.perf_counter() - t0) * 1000),
    )


def stream_chat_sse(result: ChatResult) -> Iterator[str]:
    """Stream validated answer as Server-Sent Events along with {intent, sources, confidence}."""
    meta = {
        "type": "meta",
        "intent": result.intent,
        "sources": result.sources,
        "confidence": result.confidence,
    }
    yield f"data: {json.dumps(meta, ensure_ascii=False)}\n\n"

    words = result.answer.split(" ")
    buf: list[str] = []
    for idx, w in enumerate(words):
        buf.append(w)
        if len(buf) >= 6 or idx == len(words) - 1:
            piece = " ".join(buf)
            if idx < len(words) - 1:
                piece += " "
            yield f"data: {json.dumps({'type': 'delta', 'text': piece}, ensure_ascii=False)}\n\n"
            buf = []

    done = {
        "type": "done",
        "intent": result.intent,
        "sources": result.sources,
        "confidence": result.confidence,
        "answer": result.answer,
    }
    yield f"data: {json.dumps(done, ensure_ascii=False)}\n\n"
