> **NEW — Advanced Strategy Backtesting Lab:** The sidebar **Backtesting** page now includes multi-parameter strategies, modelled costs, walk-forward holdout, reproducible data fingerprint, equity analysis and CSV trade export. See [BACKTEST_RESEARCH_GUIDE.md](BACKTEST_RESEARCH_GUIDE.md) for exact formulas, warnings and exclusions.
>
> **SarvamGB RAG Support Chatbot:** Setup, ingestion (`npm run ingest`), evals (`npm run eval`), admin ops, and deployment are documented in [SARVAM_RAG_README.md](SARVAM_RAG_README.md).

# TradePilot India — Synthetic AI Strategy & Paper Trading Lab

A complete, **locally runnable full-stack prototype** of a virtual trading website for Indian-market-style stocks and illustrative options. It includes registration/login, a responsive dark trading terminal, generated candlestick charts, watchlists, a simulated order engine, positions and P&L, an option chain, rule-based strategy generation, EMA/RSI backtests, virtual automation, demo plans, and admin statistics.

> **ALL PRICE DATA IS SYNTHETIC.** Not connected to NSE, BSE, a broker, a live feed, an LLM, or a payment gateway. The application is an educational prototype. No cash deposits, real trading, live execution, actual option pricing, historical market claims, or exchange order simulation fidelity is provided.

## Start on Windows — simplest method

1. Install **Python 3.11+** from python.org (check **Add Python to PATH** during installation).
2. Extract the ZIP into a folder.
3. Double-click **`start.bat`** (first start installs dependencies).
4. Open **http://127.0.0.1:8000** (or http://localhost:8000) and create an account.

## Start on macOS / Linux

```bash
./start.sh
```

## Manual start / development

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

App: `http://localhost:8000` · API documentation: `http://localhost:8000/docs` · Health: `http://localhost:8000/api/health`

## Docker

```bash
docker compose up --build
```

Data is stored in `data/papertrade.db` and persists across restarts. Back up this file if you want to retain demo accounts. To reset completely, stop the server, delete `data/papertrade.db`, and restart.

## Using the app

- **Register**: New accounts receive ₹10,00,000 virtual funds.
- **Overview**: Synthetic market overview, current virtual equity, margin, P&L.
- **Trading Terminal**: Buy/sell generated equities or synthetic option contracts. Market orders fill against simulated prices. Limit and stop orders remain pending until their conditions are met at a periodic poll.
- **Option Chain**: Illustrative NIFTY/BANKNIFTY CE/PE premium grid; use a contract to open the terminal. Option symbols look like `NIFTY50-24750-CE` and require an illustrative lot multiple.
- **Strategy Builder**: Enter a natural-language description mentioning e.g. `TCS`, `9 EMA and 21 EMA`, `RSI above 55`, `stop loss 1%`, `target 2%`, `5 min`. Edit generated fields, then save. This uses an **explicit local parser**, not a large language model.
- **Plans & Billing**: Select **Unlock Pro Demo — Free** to unlock backtesting and automation. This is a demo-only state change; it **does not charge money**.
- **Backtesting**: Run an EMA cross + RSI strategy over 850 generated bars. View the equity curve, metrics and trade log. Uses a simple long-only model with stated slippage and transaction-cost assumptions.
- **Automations**: Enable/disable periodic checks of completed synthetic bars. They may create virtual orders for signals.
- **History**: Review orders and wallet ledger entries.

## Optional admin

**First signup becomes admin:** On a completely new database, the first person to register through the normal signup page is assigned the `admin` role automatically. The email and password used at registration are the admin credentials; no separate admin credentials are needed. Later registrations receive the `user` role. This works atomically even for simultaneous signups. **Important:** On an existing database that already contains users, the update does not automatically promote anyone or replace an existing admin. Do not expose a fresh instance publicly before creating your own admin account, because whoever registers first will become administrator.

## Project structure

```
app/
  main.py         FastAPI routes + scheduler
  storage.py      SQLite schema, sessions, virtual wallet/order engine
  market.py       Deterministic simulated prices and candles
  strategy.py     Local prompt parser, EMA/RSI backtesting, automation
  static/
    index.html    App shell + authentication
    styles.css    Complete responsive design
    app.js        Frontend pages, charts, API integration

tests/test_app.py End-to-end API flow and isolation tests
Dockerfile, docker-compose.yml, start.bat, start.sh
```

## Run tests

```bash
python -m pytest -q
```

## Design constraints and limitations (important)

1. The stock quotes, index levels, historical candles, and option premiums are generated with deterministic math and randomness. A quote and candle do not represent the same exchange event stream.
2. Synthetic options do not model expiries, Greeks, margin frameworks, OI, implied volatility, time value, exercise, delivery, or contract-spec changes. Illustrative lot sizes are **not current NSE lot-size declarations**.
3. Cash equity short-selling is blocked; simulated positions reserve virtual buying power rather than actual broker settlement accounting. The virtual ledger is a simplified simulation, not an accounting ledger for regulated trading.
4. Backtesting runs exclusively on generated price bars with a simplistic EMA/RSI model. It does not account for market microstructure, corporate actions, actual Indian trading sessions, exchange holidays, liquidity, exact taxes, or real broker fees.
5. Automation polls periodically, only evaluates EMA crossover entries/exits on bars, and can miss intrabar events. Backtest stop-loss and target logic is **not** continuously enforced for automation. Do not use as a risk-managed live trading system.
6. Pro is unlocked by a free demo toggle. Razorpay and real subscriptions are **not** integrated. Do not use this endpoint for real payment entitlements.
7. Authentication uses PBKDF2 password hashes and seven-day opaque bearer tokens. Browser token storage, SQLite, simple workers, permissive prototype deployment assumptions, and lack of email verification make it unsuitable for deployment as a publicly accessible commercial service without further security engineering.
8. **One-worker demo only:** Do not run multiple Uvicorn worker processes; each process runs a periodic scheduler. Replace this with a durable, independently deployed, distributed-lock-protected job queue before scale.
9. You must obtain appropriate **NSE/BSE market-data rights** and qualified Indian financial regulatory guidance before connecting real prices or offering public live-market-linked paper trading. Broker access does not itself grant public quote redistribution rights.

## Productionisation checklist

For a real public offering, replace data with appropriately licensed sources and use full session-aware market feeds, secure auth with CSRF mitigations, Postgres + migrations + transactional ledger, queue with distributed locks and idempotency, realistic order and risk engine, proper options contract masters and corporate actions, payment provider server-side webhook verification, API rate limits, monitoring, HTTPS, backup and disaster recovery, retention/privacy controls, audits, legal review, load tests, and adequate trading-data compliance. The current ZIP is a functional **MVP prototype**, not a deploy-and-sell production system.


## Yahoo Finance research upgrade

This version includes an optional **personal yfinance research feed** with WebSocket price updates, Yahoo historical candles, research-mode strategy/backtesting data and stale quote safeguards. **See [RESEARCH_MODE.md](RESEARCH_MODE.md) for setup, data constraints and commercial-use restrictions.** Demo mode stays the default.

## Market Intelligence: News and Dividend Calendar (new)

The sidebar now includes **Market News** and **Dividend Calendar**, with the same dark UI as the trading screens. News cards show publisher attribution, headline, short RSS-supplied excerpt, date and a direct link to the original article. Search and source filters are included. The backend caches successful/failed fetch results for 15 minutes per process to avoid unnecessary repeated source requests; the Refresh button reuses that cache until expiry.

News sources configured: NSE official corporate-announcements RSS, BSE public announcements RSS, Moneycontrol latest-news RSS, Livemint Markets RSS and Economic Times Markets RSS. Source availability is shown; if a publisher blocks access, it is marked unavailable rather than showing made-up headlines. It requires network access on the machine running the app.

Dividend Calendar covers the **current calendar quarter in India time (Asia/Kolkata)**. It attempts to read dividend corporate-action filings from NSE's publicly accessible corporate-actions endpoint, then displays declared ex-dates and record dates. **A declared ex-date or record date is not the actual dividend payment date.** The payment date is shown only if explicitly supplied. The screen links to official NSE and BSE corporate-action listings for verification. BSE dividend data is not automatically merged into the calendar; this requires a verified source/approved integration. If NSE blocks the request, the calendar shows an unavailable warning and zero entries, not fabricated information. Dates can be incomplete.

**Rights and licensing:** Publisher and exchange feeds can impose personal/noncommercial-use restrictions, especially Mint and Economic Times. This feature is for local/private research while permissions are evaluated. Do not use it to publicly syndicate news, or launch a commercial news aggregation service without the relevant licences. The app intentionally does not copy full articles.

## Full NSE equity symbol directory (new)

The application can now **import the official NSE main-board equity securities register**
(`EQUITY_L.csv`) into the **existing SQLite database**. This extends symbol
search, watchlists, stock detail, virtual equity orders, and historical research
beyond the original sample symbols. No Supabase or Node.js installation is needed.

- On every normal server startup, a **background download** attempts an import
  from NSE, repeating approximately every 24 hours. Failed downloads do not block
  the app, erase the previous symbol list, or delete user accounts.
- To update immediately, run `python sync_nse_symbols.py` in the project folder,
  or use the authenticated administrator `POST /api/admin/instruments/sync` endpoint.
- If NSE blocks automated downloads, visit
  https://www.nseindia.in/static/market-data/securities-available-for-trading,
  download **Securities available for Equity segment (.csv)** (`EQUITY_L.csv`),
  then run `python sync_nse_symbols.py --csv "C:\\path\\to\\EQUITY_L.csv"`.
- Check `GET /api/market/instruments/status` while logged in for the actual row
  count, last successful import time and data source. If `ready=false`, the
  full NSE symbol set has **not yet been imported** on your machine.
- Search by ticker or company name in the **Watchlist**. The dropdown is
  limited to a small page of matches to avoid loading thousands of quotes.

**Scope:** This exchange file covers the NSE equity-segment list in that CSV,
including its published series; it is not a complete historical list, not the
F&O contract master, and does not guarantee coverage of SME, ETFs, mutual funds,
BSE-exclusive securities, suspended/delisted shares, or Yahoo market prices.
The last downloaded file is the effective snapshot, not an ongoing certification
of listing or trade eligibility. The demo mode uses synthetic prices only.
Yahoo research mode maps listed equities to `SYMBOL.NS` and attempts prices on
**demand**, with bounded WebSocket subscriptions and no hidden synthetic quote
fallback. Symbols with unavailable/stale quotes may be searchable but are not
reliably tradable in Yahoo research mode. Yahoo data is for permitted personal
research only, not public commercial redistribution.

## Seven-day historical Market Replay

Open **Market Replay** in the Strategy Lab. Choose a date from the last 7 **IST calendar days** (today + previous six days). Play/step through historical 1m/5m/15m candles, queue virtual orders for the *next* candle, and resume saved sessions. Replay has its own virtual ₹10 lakh wallet; ordinary paper accounts are never changed.

**Automatic retention:** replay candles, replay sessions and associated replay orders expire once the session's date drops out of the 7-day IST calendar window; purge runs at startup and just after every IST midnight. This does not delete your main SQLite database, user data or separate external backup files. See `MARKET_REPLAY_GUIDE.md` for data and execution limitations.


## Community (admins publish, members react)

The **Community** sidebar section supports authenticated opt-in membership, administrator-only announcements, pin/delete moderation, member emoji reactions, and server-enforced permissions. See `COMMUNITY_GUIDE.md`.

## Automatic stop-loss and profit target (new)

The manual Buy/Sell order ticket supports backend-managed automatic protective exits. After entry fills, the server monitors fresh quotes approximately every 12 seconds and automatically closes the protected virtual quantity on the first observed stop-loss or target trigger (OCO). The Portfolio page shows active/pending/closed brackets and allows cancelling the protection without selling the position. See `AUTO_EXIT_BRACKET_GUIDE.md` for safeguards, API details, and limitations. Always keep the backend running: an inactive/sleeping host cannot trigger exits.


## Home search and daily quote

The opening dashboard now includes NSE instrument search and an enhanced daily trading perspective banner. The daily quote rotates automatically at midnight India Standard Time. See `DASHBOARD_SEARCH_DAILY_QUOTE_GUIDE.md`.

## Security-hardened edition (November 2026)

See **SECURITY_AUDIT.md** for security findings, changes, outstanding risks and deployment instructions. Browser sessions now use HttpOnly cookies and CSRF headers, not browser localStorage tokens. Existing Python API clients can still authenticate using bearer tokens. Existing database accounts remain usable; a migration to a new database is not required.

**IMPORTANT:** The Docker image now defaults to `GOBULL_ENV=production` and deliberately fails to start until an `ADMIN_BOOTSTRAP_KEY` (random, 24+ characters) and trusted HTTPS `CORS_ORIGINS` are configured. Production hosting also needs HTTPS and durable private database storage. The ordinary Windows `start.bat` remains a local development option.

The first registration still becomes administrator, but when the bootstrap key is configured, the first user must enter it in the registration form. The bootstrap key must remain private; never commit it to Git or share it with members. In production, the bootstrap key is mandatory.

The original README above describes several early prototype stages; consult the current feature guides for the newer futures, journal, community and replay modules.
