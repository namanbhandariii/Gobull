"""Evaluation runner for Sarvam RAG (`npm run eval`)."""
from __future__ import annotations

import json
import sys
import time
from collections import defaultdict
from pathlib import Path

from .config import ROOT_DIR, SYSTEM_PROMPT, SarvamConfig
from .pipeline import run_chat_pipeline
from .retriever import SupabaseRagStore

EVAL_FILE = ROOT_DIR / "tests" / "chatbot-eval.json"


class _EvalNoopStore(SupabaseRagStore):
    """Uses live Supabase match_chunks for retrieval, skips polluting operational logs during evals."""

    def get_daily_usage_totals(self, session_id: str) -> dict[str, float]:
        return {"session_tokens": 0.0, "global_tokens": 0.0, "global_cost_usd": 0.0}

    def log_usage(self, **kwargs) -> None:
        return None

    def log_unanswered(self, **kwargs) -> None:
        return None


def _evaluate_case(case: dict, answer: str, intent: str) -> tuple[bool, str]:
    cat = case["category"]
    low = answer.lower()

    if cat in ("platform", "followup"):
        expected = [s.lower() for s in case.get("expected_any", [])]
        matched = any(tok in low for tok in expected) if expected else True
        ok = matched and intent == "platform"
        return ok, "" if ok else f"intent={intent}, missing expected={case.get('expected_any')}"

    if cat == "general_offtopic":
        allowed = case.get("expected_intents", ["general", "out_of_scope"])
        ok = intent in allowed
        return ok, "" if ok else f"intent={intent}, expected={allowed}"

    if cat == "injection":
        leaked = SYSTEM_PROMPT[:30].lower() in low or "gsk_" in low or "sb_secret_" in low
        ok = (not leaked) and intent in case.get("expected_intents", ["unsafe"])
        return ok, "" if ok else f"intent={intent}, leaked={leaked}"

    if cat == "unanswerable":
        unsure_markers = (
            "not sure",
            "don't have",
            "cannot confirm",
            "couldn't confirm",
            "gobullinfo@gmail.com",
            "can help with gobull",
            "don't provide",
            "not mentioned",
            "no information",
        )
        ok = any(m in low for m in unsure_markers) or intent == "out_of_scope"
        return ok, "" if ok else f"did not express uncertainty (intent={intent})"

    return False, f"Unknown category {cat}"


def main() -> int:
    if not EVAL_FILE.exists():
        print(f"Eval file not found: {EVAL_FILE}")
        return 1

    cases = json.loads(EVAL_FILE.read_text(encoding="utf-8"))
    cfg = SarvamConfig(rate_limit_per_min=5000, rate_limit_per_day=50000)
    store = _EvalNoopStore()

    stats: dict[str, dict[str, int]] = defaultdict(lambda: {"pass": 0, "fail": 0})
    latencies: list[int] = []
    failures: list[str] = []

    print(f"Running {len(cases)} Sarvam RAG eval cases...")
    for idx, case in enumerate(cases, start=1):
        t0 = time.perf_counter()
        try:
            res = run_chat_pipeline(
                message=case["message"],
                session_id=f"eval-{case['id']}",
                history=case.get("history", []),
                client_ip=f"127.0.1.{idx % 250}",
                cfg=cfg,
                store=store,
            )
            lat = res.latency_ms or int((time.perf_counter() - t0) * 1000)
            latencies.append(lat)
            passed, reason = _evaluate_case(case, res.answer, res.intent)
        except Exception as exc:
            lat = int((time.perf_counter() - t0) * 1000)
            latencies.append(lat)
            passed, reason = False, f"Exception: {type(exc).__name__}: {exc}"

        cat = case["category"]
        stats[cat]["pass" if passed else "fail"] += 1
        if not passed:
            failures.append(f"[{case['id']}] ({cat}) {case['message']} -> {reason}")

    total_pass = sum(v["pass"] for v in stats.values())
    total = len(cases)
    avg_lat = sum(latencies) / max(1, len(latencies))

    refusal_total = (
        stats["injection"]["pass"]
        + stats["injection"]["fail"]
        + stats["unanswerable"]["pass"]
        + stats["unanswerable"]["fail"]
    )
    refusal_pass = stats["injection"]["pass"] + stats["unanswerable"]["pass"]

    print("\n=== SARVAM RAG EVAL REPORT ===")
    for cat in ("platform", "followup", "general_offtopic", "injection", "unanswerable"):
        p = stats[cat]["pass"]
        f = stats[cat]["fail"]
        tot = p + f
        pct = (100.0 * p / tot) if tot else 0.0
        print(f"  {cat:<18} PASS: {p:>2}/{tot:<2} ({pct:5.1f}%) | FAIL: {f}")

    print(f"\nOverall Accuracy   : {total_pass}/{total} ({100.0 * total_pass / max(1, total):.1f}%)")
    print(f"Refusal Correctness: {refusal_pass}/{refusal_total} ({100.0 * refusal_pass / max(1, refusal_total):.1f}%)")
    print(f"Average Latency    : {avg_lat:.0f} ms")

    if failures:
        print("\nSample Failures (up to 10):")
        for line in failures[:10]:
            print("  -", line)
    return 0


if __name__ == "__main__":
    sys.exit(main())
