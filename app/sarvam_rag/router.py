"""FastAPI router for Sarvam RAG POST /api/chat endpoint."""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

from .config import get_config
from .guards import mask_pii
from .pipeline import ChatHttpError, run_chat_pipeline, stream_chat_sse
from .retriever import SupabaseRagStore

router = APIRouter(tags=["sarvam-chat"])


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)


class ChatRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    message: str = Field(min_length=1, max_length=4000)
    session_id: str = Field(default="anon", alias="sessionId", min_length=1, max_length=120)
    history: list[ChatTurn] = Field(default_factory=list, max_length=6)


class ChatFeedbackRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    session_id: str = Field(default="anon", alias="sessionId", min_length=1, max_length=120)
    question: str = Field(min_length=1, max_length=1000)
    answer: str = Field(min_length=1, max_length=4000)
    helpful: bool
    intent: str | None = Field(default=None, max_length=40)


def _client_ip(request: Request) -> str:
    fwd = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    if fwd:
        return fwd
    return request.client.host if request.client else "unknown"


@router.post("/api/chat")
def chat_endpoint(body: ChatRequest, request: Request) -> StreamingResponse:
    """Stream Sarvam RAG response with {intent, sources, confidence} metadata."""
    cfg = get_config()
    hist = [{"role": t.role, "content": t.content} for t in body.history[-cfg.max_history_turns :]]
    try:
        result = run_chat_pipeline(
            message=body.message,
            session_id=body.session_id,
            history=hist,
            client_ip=_client_ip(request),
            cfg=cfg,
        )
    except ChatHttpError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Chat service temporarily unavailable: {type(exc).__name__}") from exc

    return StreamingResponse(
        stream_chat_sse(result),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/api/chat/feedback")
def chat_feedback_endpoint(body: ChatFeedbackRequest) -> dict[str, bool]:
    """Store thumbs up/down feedback with PII masked."""
    try:
        SupabaseRagStore().log_feedback(
            session_id=body.session_id,
            question=mask_pii(body.question),
            answer=mask_pii(body.answer),
            helpful=body.helpful,
            intent=body.intent,
        )
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Unable to save feedback: {type(exc).__name__}") from exc
    return {"ok": True}
