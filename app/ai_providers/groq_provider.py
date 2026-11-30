"""Groq OpenAI-compatible API adapter for general trading education only.

Supports openai/gpt-oss-120b with streaming (SSE), temperature=1,
max_completion_tokens=2048, top_p=1, and reasoning_effort="medium".

Never receives private portfolio, Trading Journal, user email, or credential data.
Never logs, stores, or returns GROQ_API_KEY.
"""
from __future__ import annotations

import json
import logging
import os
import threading
from typing import Any, Iterator

import httpx

from .gemini_provider import (
    EDUCATION_SYSTEM_INSTRUCTION,
    ProviderError,
    ProviderQuotaExceeded,
    ProviderUnavailable,
    _truthy,
)

log = logging.getLogger(__name__)

DEFAULT_MODEL = "openai/gpt-oss-120b"
DEFAULT_BASE_URL = "https://api.groq.com/openai/v1"

_metrics_lock = threading.Lock()
_metrics = {"requests": 0, "successes": 0, "failures": 0, "rate_limited": 0, "last_status": "idle"}


def config() -> dict[str, Any]:
    provider = (os.getenv("GOBULL_AI_PROVIDER") or "offline").strip().lower()
    enabled = _truthy(os.getenv("GOBULL_AI_ENABLED"))
    api_key = (os.getenv("GROQ_API_KEY") or "").strip()
    model = (os.getenv("GROQ_MODEL") or DEFAULT_MODEL).strip() or DEFAULT_MODEL
    base_url = (os.getenv("GROQ_BASE_URL") or DEFAULT_BASE_URL).strip().rstrip("/") or DEFAULT_BASE_URL
    max_input = max(50, min(int(os.getenv("GOBULL_AI_MAX_INPUT_CHARS") or 500), 2000))
    max_completion_tokens = max(64, min(int(os.getenv("GROQ_MAX_COMPLETION_TOKENS") or 2048), 4096))
    timeout_sec = max(5.0, min(float(os.getenv("GOBULL_AI_TIMEOUT_SECONDS") or 25), 60.0))
    reasoning_effort = (os.getenv("GROQ_REASONING_EFFORT") or "medium").strip().lower() or "medium"
    active = enabled and bool(api_key) and provider in ("groq", "auto")
    return {
        "provider": "groq" if provider in ("groq", "auto") and bool(api_key) else provider,
        "enabled": enabled,
        "has_key": bool(api_key),
        "active": active,
        "model": model,
        "base_url": base_url,
        "max_input_chars": max_input,
        "max_completion_tokens": max_completion_tokens,
        "temperature": 1,
        "top_p": 1,
        "reasoning_effort": reasoning_effort,
        "stream": True,
        "timeout_sec": timeout_sec,
    }


def metrics_snapshot() -> dict[str, Any]:
    with _metrics_lock:
        return dict(_metrics)


def _record(key: str, status: str) -> None:
    with _metrics_lock:
        _metrics["requests"] += 1
        _metrics[key] += 1
        _metrics["last_status"] = status


def _build_messages(question: str, history: list[dict[str, str]] | None, max_chars: int) -> list[dict[str, str]]:
    msgs: list[dict[str, str]] = [{"role": "system", "content": EDUCATION_SYSTEM_INSTRUCTION}]
    if history:
        for turn in history[-6:]:
            role = (turn.get("role") or "").strip().lower()
            content = (turn.get("content") or "").strip()[:max_chars]
            if role in ("user", "assistant") and content:
                msgs.append({"role": role, "content": content})
    msgs.append({"role": "user", "content": question})
    return msgs


def stream_educational_answer(
    question: str,
    history: list[dict[str, str]] | None = None,
) -> tuple[Iterator[str], str]:
    """Stream validated general educational answer chunks from Groq API.

    Returns (chunk_iterator, model_name).
    """
    cfg = config()
    api_key = (os.getenv("GROQ_API_KEY") or "").strip()
    if not (cfg["enabled"] and api_key):
        raise ProviderUnavailable("Groq provider is not enabled or configured.")

    prompt = (question or "").strip()[: cfg["max_input_chars"]]
    if not prompt:
        raise ProviderUnavailable("Empty question.")

    url = f"{cfg['base_url']}/chat/completions"
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    messages = _build_messages(prompt, history, cfg["max_input_chars"])

    def _make_payload(include_reasoning: bool) -> dict[str, Any]:
        body: dict[str, Any] = {
            "model": cfg["model"],
            "messages": messages,
            "temperature": cfg["temperature"],
            "max_completion_tokens": cfg["max_completion_tokens"],
            "top_p": cfg["top_p"],
            "stream": True,
        }
        if include_reasoning and cfg["reasoning_effort"]:
            body["reasoning_effort"] = cfg["reasoning_effort"]
        return body

    def _iter_chunks() -> Iterator[str]:
        yielded = False
        include_reasoning = True
        for attempt in range(2):
            payload = _make_payload(include_reasoning)
            try:
                with httpx.Client(timeout=cfg["timeout_sec"]) as client:
                    with client.stream("POST", url, headers=headers, json=payload) as resp:
                        if resp.status_code == 429:
                            _record("rate_limited", "quota_exceeded")
                            raise ProviderQuotaExceeded(
                                "AI responses are temporarily unavailable. You can continue using "
                                "Sarvam's built-in educational and portfolio analysis features."
                            )
                        if resp.status_code == 400 and include_reasoning and attempt == 0:
                            err_body = resp.read().decode("utf-8", errors="ignore").lower()
                            if "reasoning_effort" in err_body:
                                log.info("Groq model %s rejected reasoning_effort; retrying without it.", cfg["model"])
                                include_reasoning = False
                                continue
                        if resp.status_code >= 400:
                            _record("failures", f"http_{resp.status_code}")
                            log.warning("Groq API returned HTTP %s.", resp.status_code)
                            raise ProviderUnavailable("External AI provider temporarily unavailable.")

                        for line in resp.iter_lines():
                            if not line:
                                continue
                            if not line.startswith("data:"):
                                continue
                            data_str = line[5:].strip()
                            if data_str == "[DONE]":
                                break
                            try:
                                chunk = json.loads(data_str)
                            except json.JSONDecodeError:
                                continue
                            choices = chunk.get("choices") or []
                            if not choices:
                                continue
                            delta = choices[0].get("delta") or {}
                            piece = delta.get("content")
                            if piece:
                                yielded = True
                                yield piece
                if not yielded:
                    _record("failures", "empty_response")
                    raise ProviderUnavailable("Groq returned an empty response.")
                _record("successes", "ok")
                return
            except ProviderError:
                raise
            except httpx.TimeoutException as exc:
                _record("failures", "timeout")
                log.warning("Groq educational request timed out.")
                raise ProviderUnavailable("External AI provider timed out.") from exc
            except Exception as exc:
                _record("failures", type(exc).__name__)
                log.warning("Groq educational request failed (%s).", type(exc).__name__)
                raise ProviderUnavailable("External AI provider temporarily unavailable.") from exc

    return _iter_chunks(), cfg["model"]


def generate_educational_answer(
    question: str,
    history: list[dict[str, str]] | None = None,
) -> tuple[str, str]:
    """Collect streamed Groq educational response into (answer_text, model_name)."""
    chunks, model_name = stream_educational_answer(question, history=history)
    text = "".join(chunks).strip()
    if not text:
        raise ProviderUnavailable("Groq returned an empty response.")
    return text, model_name
