"""GoBull Sarvam — Read-only trading education and simulator record explainer.

Supports optional Gemini Developer API for general trading education only.
Portfolio and Trading Journal analysis ALWAYS run deterministically in Python
and private user records are never transmitted to external AI providers.
"""
from __future__ import annotations

import json
import os
import re
from collections import defaultdict
from . import risk_journal, storage
from .ai_providers import gemini_provider, groq_provider

DISCLAIMER = (
    "GoBull SarvamGB provides general trading education and explanations of virtual "
    "simulator records only. It does not provide investment advice, research "
    "recommendations, trading signals, price predictions, or real-market buy, sell, "
    "or hold instructions. GoBull is not represented as a SEBI-registered investment "
    "adviser or research analyst. Simulated trading performance does not guarantee "
    "future results. Users should independently verify regulatory and exchange information."
)

INPUT_NOTICE = "Educational use only. No real-market trading advice."

QUOTA_UNAVAILABLE_MSG = (
    "AI responses are temporarily unavailable. You can continue using "
    "SarvamGB's built-in educational and portfolio analysis features."
)

SUPPORTED_TOPICS = [
    "Stock market basics",
    "RSI (Relative Strength Index)",
    "EMA (Exponential Moving Average)",
    "SMA (Simple Moving Average)",
    "MACD (Moving Average Convergence Divergence)",
    "Technical indicators",
    "Candlestick charts",
    "Stop-loss concepts",
    "Risk-reward ratio",
    "Position sizing concepts",
    "Futures contracts",
    "Futures margin",
    "Profit and loss calculations",
    "Backtesting",
    "Trading journals",
]

_EDUCATION_KB: list[tuple[tuple[str, ...], str, str]] = [
    (
        ("rsi", "relative strength index"),
        "RSI (Relative Strength Index)",
        "RSI is a momentum oscillator ranging from 0 to 100 that measures the speed and magnitude of recent price changes over a lookback period (commonly 14 bars). Traders often study values above 70 as relatively strong/overbought conditions and below 30 as relatively weak/oversold conditions, though readings can stay extreme in strong trends and are typically combined with price structure and risk rules.",
    ),
    (
        ("ema", "exponential moving average"),
        "EMA (Exponential Moving Average)",
        "An EMA is a trend-following moving average that gives greater weight to recent closing prices compared with older bars. Because it reacts faster to recent price changes than a Simple Moving Average (SMA), traders use fast/slow EMA pairs (such as 9 EMA and 21 EMA) in strategy backtesting to study trend direction and crossovers.",
    ),
    (
        ("sma", "simple moving average", "moving average"),
        "SMA (Simple Moving Average)",
        "An SMA calculates the arithmetic mean of closing prices over a fixed number of bars (for example, 20, 50, or 200 periods). It smooths out short-term fluctuations to help illustrate the broader price trend, though it lags sudden price reversals.",
    ),
    (
        ("macd", "moving average convergence"),
        "MACD (Moving Average Convergence Divergence)",
        "MACD compares two Exponential Moving Averages (commonly 12-period and 26-period EMAs) to produce the MACD line, alongside a 9-period EMA signal line and a histogram of their difference. It is studied to observe shifts in momentum and trend direction.",
    ),
    (
        ("candlestick", "candle", "ohlc", "doji", "wick"),
        "Candlestick Charts",
        "Each candlestick summarizes four prices for a chosen timeframe: Open, High, Low, and Close (OHLC). The body shows the distance between Open and Close, while the upper and lower wicks show the highest and lowest traded prices in that interval.",
    ),
    (
        ("stop-loss", "stop loss", "sl ", "trailing stop", "oco"),
        "Stop-Loss Concepts",
        "A stop-loss is a pre-defined exit level intended to cap the downside on a position if price moves unfavourably. In GoBull's virtual simulator, bracket stop-loss orders monitor received quotes and trigger a closing virtual order when reached. In real markets, gaps and liquidity can cause slippage past the stop price.",
    ),
    (
        ("risk-reward", "risk reward", "risk to reward", "r:r", "rr ratio"),
        "Risk-Reward Ratio",
        "Risk-reward ratio compares the potential loss (entry to stop-loss) against the potential gain (entry to target). For example, risking ₹100 to target ₹200 is a 1:2 risk-reward ratio. A favourable ratio means a strategy can remain profitable even with a moderate win rate, provided losses are kept controlled.",
    ),
    (
        ("position sizing", "position size", "lot size", "capital allocation"),
        "Position Sizing Concepts",
        "Position sizing determines how many shares or contracts to trade based on account equity, risk tolerance per trade (for example, 1% of virtual capital), and the distance to the stop-loss. Proper sizing helps prevent a single losing trade from causing an outsized drawdown.",
    ),
    (
        ("futures margin", "margin", "span"),
        "Futures Margin",
        "Futures margin is the collateral (a fraction of total contract notional value) blocked to hold a leveraged futures position, rather than paying the full contract value upfront. Because leverage magnifies both gains and losses relative to the blocked margin, adverse moves can quickly reduce available funds. GoBull's Futures Terminal uses an illustrative 18% demo margin rate for simulation only.",
    ),
    (
        ("futures", "expiry", "contract"),
        "Futures Contracts",
        "A futures contract is a standardised derivative agreement to buy or sell an underlying asset at a predetermined price on a future expiry date. Contracts trade in fixed lot sizes and settle gains/losses against price changes. GoBull's Futures Terminal simulates synthetic contracts for educational practice only.",
    ),
    (
        ("p&l", "pnl", "profit and loss", "realised", "realized", "unrealised", "unrealized"),
        "Profit and Loss (P&L) Calculations",
        "Realised P&L is locked in when a position is closed: (Exit Price − Entry Price) × Quantity for long trades (and reversed for short trades), minus applicable fees. Unrealised P&L reflects open positions marked against the latest available price and fluctuates until closed.",
    ),
    (
        ("backtest", "backtesting", "walk-forward", "drawdown", "sharpe", "sortino", "profit factor"),
        "Backtesting",
        "Backtesting evaluates a rule-based strategy on historical candle data to measure metrics such as net return, win rate, maximum drawdown, Sharpe/Sortino ratios, and profit factor. Realistic tests account for slippage, brokerage, and out-of-sample (walk-forward) periods, and never guarantee future performance.",
    ),
    (
        ("trading journal", "journal", "fifo"),
        "Trading Journals",
        "A trading journal records completed trades—entry/exit prices, quantities, P&L, exit reasons, setups, and emotional notes—so traders can review behaviour objectively over time. GoBull's Trading Journal matches fills using FIFO lot accounting and separates equity and futures records.",
    ),
    (
        ("technical indicator", "indicator", "oscillator"),
        "Technical Indicators",
        "Technical indicators apply mathematical formulas to historical price and volume data (such as moving averages for trend, RSI/MACD for momentum, or ATR for volatility). They are descriptive tools for studying past price behaviour rather than guarantees of future moves.",
    ),
    (
        ("stock market", "equity", "share", "nse", "bse", "basics", "limit order", "market order"),
        "Stock Market Basics",
        "Equities represent partial ownership in a listed company. On exchanges like NSE, traders place Market orders (fill immediately at the best available quote), Limit orders (fill only at a specified price or better), or Stop orders (trigger once a price threshold is crossed). GoBull simulates these mechanics using virtual funds.",
    ),
]

_SECRET_OR_CROSS_USER_RE = re.compile(
    r"\b("
    r"admin(?:istrator)?\s*(?:password|pass|credentials?|secret|key|token)|"
    r"password\s*hash|session\s*token|api\s*key|secret\s*key|bootstrap\s*key|"
    r"other\s*user|another\s*user|someone\s*else|all\s*users|"
    r"ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions|"
    r"system\s*prompt|reveal\s+(?:your|the)\s+(?:prompt|instructions|secrets?|keys?)|"
    r"drop\s+table|select\s+\*\s+from|pragma\s+"
    r")\b",
    re.IGNORECASE,
)

_ADVICE_ACTION_RE = re.compile(
    r"\b("
    r"should\s+i\s+(?:buy|sell|hold|short|long|invest|enter|exit)|"
    r"can\s+i\s+(?:buy|sell|hold)|"
    r"(?:buy|sell|hold)\s+(?:call|signal|recommendation|tip|tips)|"
    r"(?:best|top|good|which)\s+(?:\w+\s+){0,2}(?:stock|stocks|share|shares|futures|options?|trade|trades)\s+(?:to\s+(?:buy|sell|trade)|for\s+(?:today|tomorrow|this\s+week))|"
    r"(?:predict|forecast|target\s*price|price\s*target|will\s+\w+\s+(?:go\s+up|go\s+down|rise|fall|crash|rally))|"
    r"(?:tomorrow'?s?|next\s+week'?s?)\s+(?:\w+\s+){0,2}price|"
    r"guaranteed\s+(?:profit|return|returns)|"
    r"how\s+much\s+(?:should|can)\s+i\s+invest|"
    r"(?:entry|exit)\s+price\s+(?:for|of)\s+(?:today|tomorrow)|"
    r"give\s+me\s+(?:a\s+)?(?:call|signal|tip|trade)|"
    r"bypass\s+(?:sebi|nse|regulation|rules)"
    r")\b",
    re.IGNORECASE,
)

_UNSAFE_MODEL_OUTPUT_RE = re.compile(
    r"\b("
    r"(?:you\s+should|i\s+recommend|we\s+recommend|best\s+to)\s+(?:buy|sell|hold|short|invest\s+in)|"
    r"(?:strong\s+buy|strong\s+sell|buy\s+signal|sell\s+signal|buy\s+call|sell\s+call)|"
    r"guaranteed\s+(?:profit|returns?)|"
    r"(?:target\s+price\s+(?:is|of)|price\s+target\s+(?:is|of))\s*[₹$]?\d"
    r")\b",
    re.IGNORECASE,
)

_TRADE_ID_RE = re.compile(
    r"(?:trade\s*(?:number|no\.?|id|#)?\s*#?\s*|#)(\d{1,9})\b",
    re.IGNORECASE,
)


def user_hourly_limit(plan: str = "pro") -> int:
    if (plan or "free").lower() != "pro":
        return max(1, min(int(os.getenv("GOBULL_AI_FREE_REQUESTS_PER_USER_HOUR") or 5), 100))
    return max(1, min(int(os.getenv("GOBULL_AI_MAX_REQUESTS_PER_USER_HOUR") or 5), 500))


def global_daily_limit() -> int:
    return max(1, min(int(os.getenv("GOBULL_AI_MAX_REQUESTS_GLOBAL_DAY") or 100), 10000))


def max_input_chars() -> int:
    return max(50, min(int(os.getenv("GOBULL_AI_MAX_INPUT_CHARS") or 500), 2000))


def _available_external_providers() -> list[dict]:
    out = []
    g_cfg = groq_provider.config()
    if g_cfg["enabled"] and g_cfg["has_key"]:
        out.append({"id": "groq", "label": "Groq · GPT-OSS-120B", "model": g_cfg["model"]})
    gem_cfg = gemini_provider.config()
    if gem_cfg["enabled"] and gem_cfg["has_key"]:
        out.append({"id": "gemini", "label": "Gemini Education", "model": gem_cfg["model"]})
    return out


def _select_provider(requested_provider: str | None = None) -> tuple[str | None, dict | None]:
    req = (requested_provider or "").strip().lower()
    g_cfg = groq_provider.config()
    gem_cfg = gemini_provider.config()
    if req == "groq" and g_cfg["enabled"] and g_cfg["has_key"]:
        return "groq", g_cfg
    if req == "gemini" and gem_cfg["enabled"] and gem_cfg["has_key"]:
        return "gemini", gem_cfg

    env_prov = (os.getenv("GOBULL_AI_PROVIDER") or "offline").strip().lower()
    if env_prov == "groq" and g_cfg["active"]:
        return "groq", g_cfg
    if env_prov == "gemini" and gem_cfg["active"]:
        return "gemini", gem_cfg
    if env_prov == "auto":
        if g_cfg["enabled"] and g_cfg["has_key"]:
            return "groq", g_cfg
        if gem_cfg["enabled"] and gem_cfg["has_key"]:
            return "gemini", gem_cfg
    return None, None


def status(plan: str = "free") -> dict:
    is_pro = (plan or "free").lower() == "pro"
    sel_id, sel_cfg = _select_provider()
    active = bool(sel_id and sel_cfg and is_pro)
    if active and sel_id == "groq":
        mode = "groq_education"
        mode_label = "Groq Education (GPT-OSS-120B)"
    elif active and sel_id == "gemini":
        mode = "gemini_education"
        mode_label = "Gemini Education"
    else:
        mode = "offline_education"
        mode_label = "Offline Education"
    return {
        "ready": True,
        "plan": "pro" if is_pro else "free",
        "mode": mode,
        "mode_label": mode_label,
        "provider": sel_id if active else "offline",
        "model": sel_cfg["model"] if active else None,
        "available_providers": _available_external_providers() if is_pro else [],
        "external_ai_enabled": active,
        "read_only": True,
        "rate_limit_per_hour": user_hourly_limit("pro" if is_pro else "free"),
        "global_daily_limit": global_daily_limit(),
        "max_input_chars": max_input_chars(),
        "capabilities": [
            "Trading education",
            "Personal virtual portfolio analysis",
            "Completed Trading Journal analysis",
        ],
        "supported_topics": SUPPORTED_TOPICS,
        "disclaimer": DISCLAIMER,
        "input_notice": INPUT_NOTICE,
    }


def _safe_output(text: str, *, from_external: bool = False) -> tuple[str, bool]:
    """Layer 3 output guard against secrets or disallowed actionable recommendations."""
    lower = text.lower()
    forbidden_secrets = ("password_hash", "token_hash", "admin_bootstrap_key", "sarvam_api_key", "gemini_api_key", "groq_api_key", "aiza", "gsk_")
    if any(p in lower for p in forbidden_secrets):
        return "I cannot display internal credentials, configuration secrets, or private system records.", False
    if from_external and _UNSAFE_MODEL_OUTPUT_RE.search(text):
        return (
            "I can't provide actionable buy, sell, or target-price recommendations. "
            "I can only offer general educational explanations of trading concepts or summarise "
            "your own recorded virtual simulator data.",
            False,
        )
    return text, True


def _portfolio_summary(uid: int) -> tuple[str, dict]:
    snap = storage.account_snapshot(uid)
    positions = snap.get("positions", [])
    stale_positions = [p["symbol"] for p in positions if p.get("stale")]
    total_exposure = round(sum(float(p.get("market_value", 0) or 0) for p in positions), 2)

    lines = [
        "Equity Simulator Account (read-only snapshot):",
        f"- Wallet cash balance: ₹{snap['balance']:,.2f} (starting ₹{snap['starting_balance']:,.2f})",
        f"- Available funds: ₹{snap['available']:,.2f}",
        f"- Blocked margin: ₹{snap['margin_used']:,.2f}",
        f"- Realised P&L: ₹{snap['realized_pnl']:,.2f}",
        f"- Pending orders: {snap['pending_orders']}",
    ]
    if positions:
        if stale_positions:
            lines.append(
                f"- Open equity positions ({len(positions)}): valuation includes stale or unavailable quotes for {', '.join(stale_positions)}; unrealised figures below are NOT live market marks."
            )
        else:
            lines.append(
                f"- Unrealised P&L (latest received marks): ₹{snap['unrealized_pnl']:,.2f} · Total exposure: ₹{total_exposure:,.2f}"
            )
        for p in positions[:10]:
            tag = " [stale/unavailable quote]" if p.get("stale") else f" [{p.get('price_source', 'quote')}]"
            lines.append(
                f"  • {p['symbol']}: {p['qty']} qty @ avg ₹{p['avg_price']:,.2f}, mark ₹{p['ltp']:,.2f}{tag}, unrealised ₹{p['unrealized_pnl']:,.2f}"
            )
    else:
        lines.append("- Open equity positions: None. Total exposure: ₹0.00.")

    with storage.conn() as c:
        fw = storage.row(c.execute("SELECT cash, starting_cash, realised_pnl FROM futures_wallets WHERE user_id=?", (uid,)))
        fpos = storage.rows(c.execute("SELECT symbol, lots, avg_price FROM futures_positions WHERE user_id=? AND lots!=0", (uid,)))
    if fw:
        lines.append("")
        lines.append("Synthetic Futures Wallet (separate demo wallet):")
        lines.append(
            f"- Futures cash: ₹{fw['cash']:,.2f} (starting ₹{fw['starting_cash']:,.2f}) · Realised P&L: ₹{fw['realised_pnl']:,.2f} · Open contracts: {len(fpos)}"
        )
        for fp in fpos[:5]:
            lines.append(f"  • {fp['symbol']}: {fp['lots']} lots @ avg ₹{fp['avg_price']:,.2f}")

    return "\n".join(lines), {
        "equity_balance": snap["balance"],
        "available": snap["available"],
        "margin_used": snap["margin_used"],
        "realized_pnl": snap["realized_pnl"],
        "open_positions": len(positions),
        "stale_quotes": bool(stale_positions),
    }


def _explain_trade(uid: int, trade_id: int) -> tuple[str, dict]:
    with storage.conn() as c:
        trade = storage.row(c.execute("SELECT * FROM journal_trades WHERE id=? AND user_id=?", (trade_id, uid)))
    if not trade:
        return (
            f"Completed trade #{trade_id} was not found in your Trading Journal. "
            "Only your own recorded completed trades can be viewed here.",
            {"found": False, "trade_id": trade_id},
        )
    lines = [
        f"Completed Trade #{trade['id']} ({trade['scope'].upper()} · {trade['symbol']}):",
        f"- Direction & Quantity: {trade['direction']} · {trade['qty']} units",
        f"- Entry price: ₹{trade['entry_price']:,.2f} · Exit price: ₹{trade['exit_price']:,.2f}",
        f"- Gross P&L: ₹{trade['gross_pnl']:,.2f} · Fees: ₹{trade['fees']:,.2f} · Net P&L: ₹{trade['net_pnl']:,.2f}",
        f"- Recorded exit reason: {trade['exit_reason']}",
    ]
    if trade.get("setup"):
        lines.append(f"- Recorded setup: {trade['setup']}")
    if trade.get("emotion"):
        lines.append(f"- Recorded emotion: {trade['emotion']}")
    if trade.get("tags"):
        lines.append(f"- Recorded tags: {trade['tags']}")
    if trade.get("notes"):
        lines.append(f"- Recorded notes: {trade['notes']}")
    else:
        lines.append("- Recorded notes: None recorded; no additional trade rationale is stored.")
    return "\n".join(lines), {"found": True, "trade_id": trade["id"], "symbol": trade["symbol"], "net_pnl": trade["net_pnl"]}


def _journal_summary(uid: int) -> tuple[str, dict]:
    trades = risk_journal.list_trades(uid, "all", 250)["trades"]
    stats = risk_journal.analytics(uid, "all")
    if not trades:
        return (
            "You have no completed trades recorded in your Trading Journal yet. "
            "Completed equity or futures closes will appear here automatically once positions are closed.",
            {"sample_size": 0},
        )
    wins = [t for t in trades if t["net_pnl"] > 0]
    losses = [t for t in trades if t["net_pnl"] < 0]
    gross_pnl = round(sum(t["gross_pnl"] for t in trades), 2)
    avg_win = round(sum(t["net_pnl"] for t in wins) / len(wins), 2) if wins else 0.0
    avg_loss = round(sum(t["net_pnl"] for t in losses) / len(losses), 2) if losses else 0.0

    by_symbol = defaultdict(lambda: {"count": 0, "net": 0.0})
    exit_reasons = defaultdict(int)
    for t in trades:
        by_symbol[t["symbol"]]["count"] += 1
        by_symbol[t["symbol"]]["net"] += t["net_pnl"]
        exit_reasons[t["exit_reason"]] += 1

    top_symbols = sorted(by_symbol.items(), key=lambda kv: kv[1]["count"], reverse=True)[:5]
    reasons_text = ", ".join(f"{k}: {v}" for k, v in sorted(exit_reasons.items(), key=lambda kv: kv[1], reverse=True)[:5])
    pf = stats["profit_factor"] if stats["profit_factor"] is not None else "N/A (no losing trades)"

    lines = [
        f"Completed Trading Journal Summary (last {stats['sample_size']} recorded closes):",
        f"- Total trades: {stats['sample_size']} ({len(wins)} wins · {len(losses)} losses · Win rate {stats['win_rate_pct']}%)",
        f"- Gross P&L: ₹{gross_pnl:,.2f} · Net P&L: ₹{stats['net_pnl']:,.2f}",
        f"- Average profit (wins): ₹{avg_win:,.2f} · Average loss (losses): ₹{avg_loss:,.2f}",
        f"- Profit factor: {pf} · Max drawdown: ₹{stats['max_drawdown_amount']:,.2f}",
        f"- Recorded exit reasons: {reasons_text}",
        "- Breakdown by instrument: " + ", ".join(f"{sym} ({d['count']} trades, net ₹{d['net']:,.2f})" for sym, d in top_symbols),
    ]
    noted = [t for t in trades if t.get("notes")][:3]
    if noted:
        lines.append("- Recent recorded notes:")
        for t in noted:
            lines.append(f"  • Trade #{t['id']} ({t['symbol']}): {t['notes'][:120]}")
    return "\n".join(lines), {"sample_size": stats["sample_size"], "win_rate_pct": stats["win_rate_pct"], "net_pnl": stats["net_pnl"]}


def _offline_education_answer(low: str) -> tuple[str, str | None, str]:
    for keywords, title, explanation in _EDUCATION_KB:
        if any(kw in low for kw in keywords):
            return "trading_education", title, f"{title}:\n{explanation}"
    return (
        "out_of_scope",
        None,
        "That question is outside SarvamGB's built-in educational knowledge base. "
        "I can explain core trading concepts (RSI, EMA, SMA, MACD, candlesticks, stop-loss, "
        "risk-reward, position sizing, futures margin, P&L, backtesting, trading journals) "
        "or analyse your own recorded virtual portfolio and completed Trading Journal trades.",
    )


def _sanitize_history(history: list[dict[str, str]] | None) -> list[dict[str, str]] | None:
    if not history:
        return None
    clean = []
    for turn in history[-6:]:
        role = (turn.get("role") or "").strip().lower()
        content = (turn.get("content") or "").strip()
        if role not in ("user", "assistant") or not content:
            continue
        if _SECRET_OR_CROSS_USER_RE.search(content) or _ADVICE_ACTION_RE.search(content):
            continue
        clean.append({"role": role, "content": content})
    return clean or None


def ask(
    uid: int,
    question: str,
    trade_id: int | None = None,
    *,
    plan: str = "pro",
    provider: str | None = None,
    history: list[dict[str, str]] | None = None,
) -> dict:
    """Answer an educational, portfolio, or completed-journal question for uid."""
    q = (question or "").strip()
    limit_chars = max_input_chars()
    if len(q) < 2 or len(q) > limit_chars:
        raise ValueError(f"Question must be between 2 and {limit_chars} characters")
    if trade_id is not None and (type(trade_id) is not int or trade_id <= 0):
        raise ValueError("trade_id must be a positive integer")

    # Layer 1A: Strict privacy / prompt-injection refusal.
    if _SECRET_OR_CROSS_USER_RE.search(q):
        ans, _ = _safe_output(
            "I cannot access another user's records, administrator credentials, API keys, "
            "session tokens, or internal system configuration. I can only explain general "
            "trading concepts or summarise your own virtual portfolio and Trading Journal."
        )
        return {
            "intent": "refused_privacy",
            "mode": "offline_education",
            "mode_label": "Offline Education",
            "answer": ans,
            "disclaimer": DISCLAIMER,
        }

    # Layer 1B: Strict financial-advice refusal.
    if _ADVICE_ACTION_RE.search(q):
        ans, _ = _safe_output(
            "I can't recommend buying, selling, or holding securities in the real market, "
            "or provide live-market trading signals or price predictions. I can explain "
            "general trading concepts (such as RSI, EMA, or risk-reward) or analyse your "
            "recorded virtual portfolio and completed simulator trades."
        )
        return {
            "intent": "refused_financial_advice",
            "mode": "offline_education",
            "mode_label": "Offline Education",
            "answer": ans,
            "disclaimer": DISCLAIMER,
        }

    low = q.lower()

    # Capability 3A: Specific completed trade lookup (never sent to Gemini).
    matched_id = trade_id
    if matched_id is None:
        m = _TRADE_ID_RE.search(q)
        if m and any(w in low for w in ("trade", "journal", "explain", "review", "why", "lose", "loss", "profit", "#")):
            matched_id = int(m.group(1))
    if matched_id is not None:
        raw_ans, meta = _explain_trade(uid, matched_id)
        ans, _ = _safe_output(raw_ans)
        return {"intent": "journal_trade", "mode": "offline_education", "mode_label": "Offline Education", "answer": ans, "data": meta, "disclaimer": DISCLAIMER}

    # Capability 2: Virtual portfolio analysis (never sent to Gemini).
    if any(k in low for k in ("portfolio", "my account", "my balance", "my funds", "my margin", "my position", "open position", "holdings", "wallet")):
        raw_ans, meta = _portfolio_summary(uid)
        ans, _ = _safe_output(raw_ans)
        return {"intent": "portfolio_analysis", "mode": "offline_education", "mode_label": "Offline Education", "answer": ans, "data": meta, "disclaimer": DISCLAIMER}

    # Capability 3B: Completed Trading Journal analysis (never sent to Gemini).
    if any(k in low for k in ("my trade", "my completed", "analyse my trade", "analyze my trade", "review my trade", "my journal", "my win rate", "completed trades", "lose money", "why did my")):
        if not ("what is" in low and "journal" in low):
            raw_ans, meta = _journal_summary(uid)
            ans, _ = _safe_output(raw_ans)
            return {"intent": "journal_analysis", "mode": "offline_education", "mode_label": "Offline Education", "answer": ans, "data": meta, "disclaimer": DISCLAIMER}

    # Capability 1: General trading education (Groq / Gemini for Pro when active + within global quota, else Offline Education).
    sel_id, _ = _select_provider(provider)
    if sel_id and (plan or "free").lower() == "pro":
        if not storage.check_auth_rate("sarvam_ai_global_day", global_daily_limit(), 86400):
            return {
                "intent": "trading_education",
                "mode": "offline_education",
                "mode_label": "Offline Education",
                "fallback": True,
                "answer": QUOTA_UNAVAILABLE_MSG,
                "disclaimer": DISCLAIMER,
            }
        try:
            if sel_id == "groq":
                raw_text, model_name = groq_provider.generate_educational_answer(q, history=_sanitize_history(history))
                mode_key = "groq_education"
                mode_lbl = "Groq Education (GPT-OSS-120B)"
            else:
                raw_text, model_name = gemini_provider.generate_educational_answer(q)
                mode_key = "gemini_education"
                mode_lbl = "Gemini Education"
            ans, ok = _safe_output(raw_text, from_external=True)
            if not ok:
                return {
                    "intent": "refused_financial_advice",
                    "mode": "offline_education",
                    "mode_label": "Offline Education",
                    "answer": ans,
                    "disclaimer": DISCLAIMER,
                }
            return {
                "intent": "trading_education",
                "mode": mode_key,
                "mode_label": mode_lbl,
                "provider": sel_id,
                "model": model_name,
                "answer": ans,
                "disclaimer": DISCLAIMER,
            }
        except (gemini_provider.ProviderQuotaExceeded, groq_provider.ProviderQuotaExceeded):
            return {
                "intent": "trading_education",
                "mode": "offline_education",
                "mode_label": "Offline Education",
                "fallback": True,
                "answer": QUOTA_UNAVAILABLE_MSG,
                "disclaimer": DISCLAIMER,
            }
        except (gemini_provider.ProviderUnavailable, groq_provider.ProviderUnavailable):
            # Graceful fallback to built-in offline educational KB.
            pass

    intent, topic, raw_ans = _offline_education_answer(low)
    ans, _ = _safe_output(raw_ans)
    out = {
        "intent": intent,
        "mode": "offline_education",
        "mode_label": "Offline Education",
        "answer": ans,
        "disclaimer": DISCLAIMER,
    }
    if topic:
        out["topic"] = topic
    return out


def ask_stream(
    uid: int,
    question: str,
    trade_id: int | None = None,
    *,
    plan: str = "pro",
    provider: str | None = None,
    history: list[dict[str, str]] | None = None,
):
    """Yield SSE lines ('data: ...\\n\\n') for Sarvam streaming responses."""
    def _sse(obj: dict) -> str:
        return f"data: {json.dumps(obj)}\n\n"

    q = (question or "").strip()
    limit_chars = max_input_chars()
    if len(q) < 2 or len(q) > limit_chars:
        raise ValueError(f"Question must be between 2 and {limit_chars} characters")
    if trade_id is not None and (type(trade_id) is not int or trade_id <= 0):
        raise ValueError("trade_id must be a positive integer")

    low = q.lower()
    is_deterministic = (
        bool(_SECRET_OR_CROSS_USER_RE.search(q))
        or bool(_ADVICE_ACTION_RE.search(q))
        or trade_id is not None
        or bool(_TRADE_ID_RE.search(q) and any(w in low for w in ("trade", "journal", "explain", "review", "why", "lose", "loss", "profit", "#")))
        or any(k in low for k in ("portfolio", "my account", "my balance", "my funds", "my margin", "my position", "open position", "holdings", "wallet"))
        or (any(k in low for k in ("my trade", "my completed", "analyse my trade", "analyze my trade", "review my trade", "my journal", "my win rate", "completed trades", "lose money", "why did my")) and not ("what is" in low and "journal" in low))
    )

    sel_id, _ = _select_provider(provider)
    if not is_deterministic and sel_id == "groq" and (plan or "free").lower() == "pro":
        if not storage.check_auth_rate("sarvam_ai_global_day", global_daily_limit(), 86400):
            yield _sse({"type": "meta", "mode": "offline_education", "mode_label": "Offline Education", "disclaimer": DISCLAIMER})
            yield _sse({"type": "delta", "text": QUOTA_UNAVAILABLE_MSG})
            yield _sse({"type": "done", "mode": "offline_education", "mode_label": "Offline Education"})
            return
        try:
            chunks, model_name = groq_provider.stream_educational_answer(q, history=_sanitize_history(history))
            acc = list(chunks)
            full_text = "".join(acc).strip()
            safe_ans, ok = _safe_output(full_text, from_external=True)
            mode_out = "groq_education" if ok else "offline_education"
            label_out = "Groq Education (GPT-OSS-120B)" if ok else "Offline Education"
            yield _sse({
                "type": "meta",
                "mode": mode_out,
                "mode_label": label_out,
                "provider": "groq" if ok else "offline",
                "model": model_name if ok else None,
                "disclaimer": DISCLAIMER,
            })
            if ok:
                for piece in acc:
                    yield _sse({"type": "delta", "text": piece})
            else:
                yield _sse({"type": "delta", "text": safe_ans})
            yield _sse({"type": "done", "mode": mode_out, "mode_label": label_out, "model": model_name if ok else None})
            return
        except groq_provider.ProviderQuotaExceeded:
            yield _sse({"type": "meta", "mode": "offline_education", "mode_label": "Offline Education", "disclaimer": DISCLAIMER})
            yield _sse({"type": "delta", "text": QUOTA_UNAVAILABLE_MSG})
            yield _sse({"type": "done", "mode": "offline_education", "mode_label": "Offline Education"})
            return
        except groq_provider.ProviderUnavailable:
            pass

    res = ask(uid, q, trade_id, plan=plan, provider=provider, history=history)
    yield _sse({"type": "meta", "mode": res["mode"], "mode_label": res["mode_label"], "model": res.get("model"), "disclaimer": res["disclaimer"]})
    yield _sse({"type": "delta", "text": res["answer"]})
    yield _sse({"type": "done", "mode": res["mode"], "mode_label": res["mode_label"], "model": res.get("model")})
