"""CLI admin report for Sarvam RAG operations (`python -m app.sarvam_rag.admin_report`)."""
from __future__ import annotations

import sys

from dotenv import load_dotenv

from .config import ROOT_DIR
from .retriever import SupabaseRagStore


def main() -> int:
    load_dotenv(ROOT_DIR / ".env", override=False)
    data = SupabaseRagStore().get_admin_ops_summary(limit=25)

    print("=== DAILY USAGE & COST ===")
    for row in data["daily_usage"]:
        tot = row["prompt_tokens"] + row["completion_tokens"]
        print(f"  {row['day']} | reqs={row['requests']} | tokens={tot} | est_cost=${row['estimated_cost_usd']:.6f}")
    if not data["daily_usage"]:
        print("  (none)")

    print("\n=== UNANSWERED QUESTIONS (latest 25) ===")
    for q in data["unanswered_questions"]:
        print(f"  - [{q.get('language', '')}] {q.get('question', '')}")
    if not data["unanswered_questions"]:
        print("  (none)")

    print("\n=== THUMBS-DOWN FEEDBACK (latest 25) ===")
    for fb in data["thumbs_down"]:
        print(f"  - Q: {fb.get('question', '')} | Intent: {fb.get('intent', '')}")
    if not data["thumbs_down"]:
        print("  (none)")

    return 0


if __name__ == "__main__":
    sys.exit(main())
