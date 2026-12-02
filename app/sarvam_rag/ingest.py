"""Ingestion pipeline for /knowledge/gobull-knowledge.md -> Supabase pgvector."""
from __future__ import annotations

import hashlib
import os
import re
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

from .config import KNOWLEDGE_FILE, SarvamConfig, get_config, supabase_credentials

try:
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parent.parent.parent / ".env", override=False)
except ImportError:
    pass


@dataclass
class KnowledgeChunk:
    id: str
    content: str
    metadata: dict[str, Any]
    content_hash: str


def _word_count(text: str) -> int:
    return len(re.findall(r"\S+", text))


def _slug(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s[:48] or "section"


def _split_into_units(section_body: str) -> list[str]:
    """Split a markdown section into atomic units: Q&A pairs stay together; bullets/sentences never split mid-sentence."""
    lines = section_body.splitlines()
    units: list[str] = []
    cur: list[str] = []

    def _flush() -> None:
        nonlocal cur
        block = "\n".join(cur).strip()
        if block:
            units.append(block)
        cur = []

    i = 0
    while i < len(lines):
        line = lines[i]
        stripped = line.strip()
        # Keep "- **Q:** ... \n  **A:** ..." together in one atomic unit
        if stripped.startswith("- **Q:**") or stripped.startswith("**Q:**"):
            _flush()
            cur = [line]
            i += 1
            while i < len(lines) and lines[i].strip() and not lines[i].strip().startswith(("- **Q:**", "**Q:**", "## ")):
                cur.append(lines[i])
                i += 1
            _flush()
            continue
        if not stripped:
            _flush()
        elif stripped.startswith("- ") or stripped.startswith("* ") or re.match(r"^\d+\.\s", stripped):
            # If previous lines were a bullet/item, flush so each bullet/numbered step is a clean unit
            if cur and not cur[-1].strip().startswith(("- ", "* ")):
                pass
            _flush()
            cur = [line]
        else:
            cur.append(line)
        i += 1
    _flush()

    # If any non-Q&A unit exceeds max words, split by sentence boundaries (never mid-sentence)
    final_units: list[str] = []
    for u in units:
        if "**Q:**" in u or _word_count(u) <= 450:
            final_units.append(u)
            continue
        sentences = re.split(r"(?<=[.!?])\s+(?=[A-Z0-9`\[])", u)
        for sent in sentences:
            s = sent.strip()
            if s:
                final_units.append(s)
    return final_units


def chunk_markdown(text: str, *, source_file: str = "knowledge/gobull-knowledge.md", cfg: SarvamConfig | None = None) -> list[KnowledgeChunk]:
    """Split markdown by headings first, then ~300-500 word chunks with ~50 word overlap."""
    cfg = cfg or get_config()
    now = int(time.time())
    sections: list[tuple[str, str]] = []
    cur_title = "GoBull Knowledge Base"
    cur_lines: list[str] = []

    for line in text.splitlines():
        m = re.match(r"^(#{1,3})\s+(.+?)\s*$", line)
        if m:
            body = "\n".join(cur_lines).strip()
            if body:
                sections.append((cur_title, body))
            cur_title = m.group(2).strip()
            cur_lines = []
        else:
            cur_lines.append(line)
    if cur_lines:
        body = "\n".join(cur_lines).strip()
        if body:
            sections.append((cur_title, body))

    chunks: list[KnowledgeChunk] = []
    for title, body in sections:
        if title.strip().lower().startswith("unresolved (not for chatbot)"):
            continue
        units = _split_into_units(body)
        if not units:
            continue

        sec_slug = _slug(title)
        category = re.sub(r"^\d+\.\s*", "", title).strip()
        sec_chunks: list[str] = []
        buf: list[str] = []
        buf_words = 0

        for unit in units:
            uw = _word_count(unit)
            if buf and (buf_words + uw > cfg.chunk_max_words or (buf_words >= cfg.chunk_min_words and buf_words + uw > 420)):
                sec_chunks.append("\n".join(buf).strip())
                # Build ~50-word overlap from tail units (never splitting mid-sentence)
                overlap_buf: list[str] = []
                ov_words = 0
                for prev_u in reversed(buf):
                    pw = _word_count(prev_u)
                    if ov_words + pw <= cfg.chunk_overlap_words or not overlap_buf:
                        if pw <= cfg.chunk_overlap_words * 2:
                            overlap_buf.insert(0, prev_u)
                            ov_words += pw
                        else:
                            break
                    else:
                        break
                buf = overlap_buf
                buf_words = ov_words
            buf.append(unit)
            buf_words += uw
        if buf:
            sec_chunks.append("\n".join(buf).strip())

        for idx, body_text in enumerate(sec_chunks):
            full_content = f"Section: {title}\n{body_text}"
            cid = f"{sec_slug}__{idx}"
            chash = hashlib.sha256(full_content.encode("utf-8")).hexdigest()
            chunks.append(
                KnowledgeChunk(
                    id=cid,
                    content=full_content,
                    content_hash=chash,
                    metadata={
                        "section_title": title,
                        "category": category,
                        "source_file": source_file,
                        "chunk_index": idx,
                        "content_hash": chash,
                        "updated_at": now,
                    },
                )
            )
    return chunks


def embed_texts_gemini(texts: list[str], *, cfg: SarvamConfig | None = None) -> list[list[float]]:
    """Embed texts in batches using Gemini embedding API with exponential backoff."""
    cfg = cfg or get_config()
    api_key = (os.getenv("GEMINI_API_KEY") or "").strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is required for Gemini embeddings.")
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key)
    out: list[list[float]] = []
    batch_size = max(1, cfg.embed_batch_size)
    for start in range(0, len(texts), batch_size):
        batch = texts[start : start + batch_size]
        delay = 1.0
        for attempt in range(5):
            try:
                res = client.models.embed_content(
                    model=cfg.gemini_embed_model,
                    contents=batch,
                    config=types.EmbedContentConfig(output_dimensionality=cfg.embed_dimensions),
                )
                for emb in res.embeddings:
                    out.append(list(emb.values))
                break
            except Exception as exc:
                if attempt == 4:
                    raise RuntimeError(f"Gemini embedding failed after retries: {type(exc).__name__}") from exc
                time.sleep(delay)
                delay *= 2.0
    return out


class SupabaseVectorClient:
    """Server-side Supabase PostgREST client using SUPABASE_SERVICE_KEY."""

    def __init__(self, url: str, service_key: str) -> None:
        if not url or not service_key:
            raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_KEY (or SUPABASE_SERVICE_ROLE_KEY) are required.")
        self.url = url.rstrip("/")
        self.host = urlparse(self.url).netloc or self.url
        self.key_prefix = service_key[:12]
        self.headers = {
            "apikey": service_key,
            "Content-Type": "application/json",
        }
        # Legacy JWT keys (eyJ...) also require Authorization: Bearer; new sb_secret_ keys must only use apikey.
        if not service_key.startswith("sb_secret_"):
            self.headers["Authorization"] = f"Bearer {service_key}"

    def fetch_existing_hashes(self) -> dict[str, str]:
        print(f"Supabase host: {self.host} | key prefix: {self.key_prefix}")
        with httpx.Client(timeout=20) as client:
            r = client.get(
                f"{self.url}/rest/v1/knowledge_chunks",
                headers=self.headers,
                params={"select": "id,content_hash"},
            )
            if r.status_code >= 400:
                print(f"Supabase HTTP {r.status_code}: {r.text}")
                raise RuntimeError(f"Supabase request failed (HTTP {r.status_code}): {r.text}")
            return {row["id"]: row["content_hash"] for row in r.json()}

    def upsert_chunks(self, rows: list[dict[str, Any]]) -> None:
        if not rows:
            return
        headers = {**self.headers, "Prefer": "resolution=merge-duplicates,return=minimal"}
        with httpx.Client(timeout=30) as client:
            for start in range(0, len(rows), 25):
                r = client.post(
                    f"{self.url}/rest/v1/knowledge_chunks",
                    headers=headers,
                    json=rows[start : start + 25],
                )
                r.raise_for_status()

    def delete_ids(self, ids: list[str]) -> None:
        if not ids:
            return
        with httpx.Client(timeout=20) as client:
            for cid in ids:
                r = client.delete(
                    f"{self.url}/rest/v1/knowledge_chunks",
                    headers=self.headers,
                    params={"id": f"eq.{cid}"},
                )
                r.raise_for_status()


def run_ingestion(knowledge_path: Path | None = None) -> dict[str, int]:
    cfg = get_config()
    path = knowledge_path or KNOWLEDGE_FILE
    if not path.exists():
        raise FileNotFoundError(f"Knowledge file not found: {path}")

    raw_text = path.read_text(encoding="utf-8")
    chunks = chunk_markdown(raw_text, source_file="knowledge/gobull-knowledge.md", cfg=cfg)
    url, key = supabase_credentials()
    sb = SupabaseVectorClient(url, key)
    existing = sb.fetch_existing_hashes()

    to_add: list[KnowledgeChunk] = []
    to_update: list[KnowledgeChunk] = []
    skipped = 0
    current_ids = {c.id for c in chunks}

    for c in chunks:
        if c.id not in existing:
            to_add.append(c)
        elif existing[c.id] != c.content_hash:
            to_update.append(c)
        else:
            skipped += 1

    to_delete = [cid for cid in existing.keys() if cid not in current_ids]
    changed = to_add + to_update

    if changed:
        embeddings = embed_texts_gemini([c.content for c in changed], cfg=cfg)
        rows = [
            {
                "id": c.id,
                "content": c.content,
                "embedding": emb,
                "metadata": c.metadata,
                "content_hash": c.content_hash,
                "updated_at": c.metadata["updated_at"],
            }
            for c, emb in zip(changed, embeddings)
        ]
        sb.upsert_chunks(rows)

    if to_delete:
        sb.delete_ids(to_delete)

    summary = {
        "total_chunks": len(chunks),
        "added": len(to_add),
        "updated": len(to_update),
        "deleted": len(to_delete),
        "skipped": skipped,
    }
    print(
        f"Sarvam Knowledge Ingestion Complete -> "
        f"added: {summary['added']}, updated: {summary['updated']}, "
        f"deleted: {summary['deleted']}, skipped: {summary['skipped']} "
        f"(total: {summary['total_chunks']})"
    )
    return summary


if __name__ == "__main__":
    run_ingestion()
