# GoBull Knowledge Base

## 1. About GoBull
- GoBull is a web-based paper trading simulator and trading education platform focused on Indian stock market-style equities, futures, and illustrative options [source: README.md, app/static/index.html].
- It is designed for learners and traders who want to practice placing trades, test rule-based strategies, study market concepts, and track a trading journal without using real money [source: app/static/index.html, app/static/academy.js, PERSONAL_RISK_AND_JOURNAL_GUIDE.md].
- GoBull is not a stockbroker and is not connected to NSE, BSE, any live exchange execution engine, or any payment gateway [source: README.md, ORDER_TICKET_GUIDE.md].
- All trades, wallets, and P&L inside GoBull are virtual and for educational simulation only [source: app/static/index.html, app/static/app.js].

## 2. Features
- **Home Dashboard:** Shows your virtual portfolio equity, profit/loss since start, a market-reference sparkline, NSE/BSE index cards, top gainers and losers, your watchlist preview, an NSE stock search bar, a daily trading perspective quote (rotates at 00:00 IST), and three market insight cards (Daily Top Gainers & Losers, Best/Worst Sector This Month, and 52-Week High/Low) [source: app/static/gobull.js, app/static/market-cards.js, DASHBOARD_SEARCH_DAILY_QUOTE_GUIDE.md, MARKET_CARDS_GUIDE.md].
- **Watchlist & NSE Equity Directory:** Lets you search over 2,600 official NSE main-board equities synced from NSE `EQUITY_L.csv`, save stocks to your watchlist, and view individual stock detail pages [source: app/instrument_catalog.py, app/data/EQUITY_L.csv, app/static/gobull.js].
- **Trading Terminal & Order Ticket:** Lets you buy or sell equities and synthetic options using Market, Limit, or Stop-loss trigger orders, with a mandatory 2-step order review dialog and optional automatic OCO (One-Cancels-Other) Stop-Loss and Take-Profit brackets [source: app/static/app.js, app/static/order-ticket.js, app/storage.py, AUTO_EXIT_BRACKET_GUIDE.md].
- **Portfolio & Order History:** Tracks open positions, margin used, realised and unrealised P&L, active/waiting auto-exit brackets, filled/pending/cancelled orders (up to 200), and your virtual funds ledger [source: app/static/gobull.js, app/static/app.js, app/main.py].
- **Option Chain:** Displays an illustrative NIFTY 50 and BANK NIFTY CE/PE option chain with 15 strikes around spot in demo mode [source: app/market.py, app/static/app.js].
- **Futures Terminal:** Provides a separate ₹10,00,000 virtual futures wallet for long and short trading on 3-month rolling synthetic contracts (`NIFTY50`, `BANKNIFTY`, `RELIANCE`, `SBIN`), with optional Stop-Loss and Take-Profit protection and automatic cash settlement at expiry [source: app/futures.py, app/static/futures.js, FUTURES_TERMINAL_GUIDE.md].
- **Market Academy:** An interactive educational simulation terminal with 73 predefined scenarios across 6 categories (Technical Indicators, Candlestick Patterns, Chart Patterns, Smart Money Concepts, Price Action, Market Structure), supporting 7 timeframes (`1m` to `1d`), 10 calculated indicators (RSI, MACD, EMA 9/21/50/200, SMA 20/50, Bollinger Bands, VWAP), playback speeds (`0.5x` to `10x`), Guided Learning vs. Observation modes, optional "What happens next?" challenges, full-screen preview, and saved progress [source: app/static/academy.js, app/static/academy-engine.js, app/static/academy-scenarios-1.js, app/static/academy-scenarios-2.js, app/storage.py].
- **Strategy Builder & Automations:** Converts plain-English strategy ideas using a local rule parser into editable EMA/RSI strategies, and lets Pro users automate bar-close virtual orders every 12 seconds [source: app/strategy.py, app/main.py, app/static/app.js].
- **Strategy Backtest Pro (Research Lab):** Lets users build multi-rule strategies (EMA, SMA, RSI, Close, Volume, ATR; up to 6 rules combined with AND/OR), configure slippage, spread, and fees, run walk-forward train/test splits with bounded optimization, view Sharpe/Sortino/Calmar/CAGR/drawdown metrics, and export trades to CSV [source: app/backtest_lab.py, app/static/research-lab.js, BACKTEST_RESEARCH_GUIDE.md].
- **7-Day Market Replay:** Lets Pro users replay historical `1m`, `5m`, or `15m` candles from the last 7 IST calendar days (09:15–15:29 IST) without seeing future bars, using a separate ₹10,00,000 replay wallet [source: app/replay.py, app/static/replay.js, MARKET_REPLAY_GUIDE.md].
- **My Risk Limits:** Lets you set independent daily loss, max trade risk %, max open positions, max trades per day, max order notional, max gross exposure, max consecutive losses, and mandatory stop-loss rules separately for Equity and Futures [source: app/risk_journal.py, app/static/risk-journal.js, PERSONAL_RISK_AND_JOURNAL_GUIDE.md].
- **Trading Journal:** Automatically logs open lots and FIFO-matched closed trades across Equity and Futures, lets you record setup, emotion, tags, and notes, shows win-rate/drawdown/profit-factor analytics, and exports to CSV [source: app/risk_journal.py, app/static/risk-journal.js].
- **Market News & Dividend Calendar:** Shows read-only RSS news headlines from NSE, BSE, Moneycontrol, Livemint, and Economic Times (cached 15 minutes), plus current-quarter NSE dividend corporate action dates [source: app/news_dividends.py, app/static/app.js].
- **Community:** Provides an announcements feed posted by admins where users can opt in to join, react with 6 fixed emojis, or leave at any time [source: app/community.py, app/static/community.js, COMMUNITY_GUIDE.md].
- **Sarvam Assistant:** Read-only trading education and personal virtual portfolio/journal explainer supporting built-in offline explanations and optional external AI (`groq` or `gemini`) for Pro users [source: app/sarvam_assistant.py, app/ai_providers/groq_provider.py, app/ai_providers/gemini_provider.py].
- **Admin Panel:** Available only to admin accounts for viewing platform stats, searching users, upgrading/downgrading users between Free and Pro (30-day or Lifetime), and syncing the NSE directory [source: app/main.py, app/storage.py, app/static/app.js].
- **Terms, Privacy & Refund Policy Page:** Accessible from the login screen and **Settings → Terms & Privacy** (`data-page="legal"`), displaying GoBull's Terms of Service, Privacy Policy, Refund & Cancellation Policy, and support contact details [source: app/static/index.html, app/static/app.js].

## 3. User Journeys / How-To
- **Create an Account (Sign Up):**
  1. Open GoBull in your browser and click **Create an account** on the login screen [source: app/static/index.html, app/static/app.js].
  2. Enter your full name, email address, and a password of at least 8 characters [source: app/static/index.html].
  3. If you are the first account on a production server with `ADMIN_BOOTSTRAP_KEY` configured, enter the Admin setup key [source: app/static/index.html, app/storage.py].
  4. Click **Create account** to enter your workspace with ₹10,00,000 in virtual paper funds [source: app/static/app.js, app/storage.py].
- **Sign In:**
  1. Enter your registered email address and password on the welcome screen [source: app/static/index.html].
  2. Click **Sign in** to load your workspace [source: app/static/index.html, app/static/app.js].
- **Reset a Forgotten Password:**
  1. On the login card, click **Forgot password?** and enter your registered email address [source: app/static/index.html, app/static/app.js].
  2. Submit to generate a 15-minute reset token (`POST /api/auth/forgot-password`), sent via SMTP if configured or assisted via `gobullinfo@gmail.com` [source: app/main.py, app/storage.py].
  3. Paste the reset token and your new password (at least 8 characters) to complete the reset (`POST /api/auth/reset-password`) and sign in [source: app/main.py, app/static/app.js].
- **Delete Your Account:**
  1. Open **Settings** from the sidebar and scroll to **Danger Zone · Delete Account** [source: app/static/app.js].
  2. Enter your current password, click **Delete Account**, and confirm to permanently erase your account and simulation records (`DELETE /api/account`) [source: app/main.py, app/storage.py, app/static/app.js].
- **Search and View a Stock:**
  1. Use the search bar on **Home** or **Watchlist** and type an NSE stock symbol or company name (for example `RELIANCE`, `TCS`, or `HDFCAMC`) [source: app/static/gobull.js, app/instrument_catalog.py].
  2. Click a stock row to open its Stock Detail page, switch chart intervals (`1D` to `5Y`), or click **Add +** to save it to your Watchlist [source: app/static/gobull.js].
- **Place an Equity or Option Trade:**
  1. Open **Trading Terminal** (or click **Buy** / **Sell** on a Stock Detail page) [source: app/static/app.js, app/static/gobull.js].
  2. Choose **BUY** or **SELL**, select **Market**, **Limit**, or **Stop trigger**, enter quantity (options require multiples of lot size), and optionally add Stop-Loss / Target levels [source: app/static/app.js, app/static/order-ticket.js].
  3. Review the estimated notional and funds in the 2-step **Order Review** modal and confirm to submit [source: app/static/order-ticket.js].
- **Trade in the Futures Terminal:**
  1. Open **Futures Terminal** from the sidebar [source: app/static/index.html].
  2. Select a synthetic contract (for example `NIFTY50`, `BANKNIFTY`, `RELIANCE`, or `SBIN` expiry), choose **BUY** or **SELL**, enter 1 to 20 lots, and optionally set Stop-Loss / Take-Profit [source: app/futures.py, app/static/futures.js].
  3. Submit the trade; open positions and auto-protection appear in the Futures dashboard [source: app/static/futures.js].
- **Practice in Market Academy:**
  1. Open **Market Academy** from the sidebar [source: app/static/index.html].
  2. Browse categories or search the Scenario Library, then click **Simulate →** on any scenario [source: app/static/academy.js].
  3. Use **Play/Pause**, **Prev/Next**, **Speed (`0.5x`–`10x`)**, timeframe buttons (`1m`–`1d`), indicator chips, **Guided Learning** vs. **Observation** mode, and **⛶ Full Screen** to study how the pattern develops [source: app/static/academy.js].
- **Run a Backtest in Strategy Backtest Pro:**
  1. Open **Backtesting** from the sidebar [source: app/static/index.html, app/static/app.js].
  2. Choose a stock/index, timeframe, date range, entry/exit rules, capital, stop/target/trailing stop, and transaction costs [source: app/backtest_lab.py, app/static/research-lab.js].
  3. Click Run to generate metrics, equity curve, and downloadable CSV trade log [source: app/static/research-lab.js].
- **Set Personal Risk Limits & Review Trading Journal:**
  1. Open **My Risk Limits**, choose **Equity** or **Futures**, enable the policy, enter your desired caps, and save [source: app/static/risk-journal.js, app/risk_journal.py].
  2. Open **Trading Journal** to inspect closed FIFO trades, add setup/emotion/tags/notes, or export CSV [source: app/static/risk-journal.js].
- **Request Pro Tier Access:**
  1. Open **Plans & Billing** from the sidebar [source: app/static/index.html, app/static/app.js].
  2. Click the Pro card or **Request Access** button [source: app/static/app.js].
  3. Copy the pre-filled email template and send it to `gobullinfo@gmail.com` from your mail app so an administrator can activate Pro on your account [source: app/static/app.js].
- **Upgrade or Downgrade a User (Admin Only):**
  1. Sign in with an `admin` account and open **Admin Panel** [source: app/static/index.html, app/static/app.js].
  2. Filter by email or name in **User & Plan Management** and click **Pro 30d**, **Pro Lifetime**, or **Set Free** [source: app/static/app.js, app/main.py].

## 4. Pricing, Plans & Fees
- **Free Tier (`plan='free'`):**
  - Price returned by API: ₹0 / forever [source: app/main.py, app/static/app.js].
  - Starting virtual paper balance: ₹10,00,000 (`1,000,000`) [source: app/main.py, app/storage.py].
  - Includes Home, Watchlist, Equity Trading, Futures Terminal, Portfolio, Order History, Market News, Dividend Calendar, Community (read & react), Trading Journal, My Risk Limits, Market Academy, **2 strategy backtests per month** (30-day rolling window) on `/api/lab/backtest`, and Sarvam Assistant at **5 questions per hour** (offline educational knowledge base only) [source: app/static/app.js, app/main.py, app/sarvam_assistant.py].
- **Pro Tier (`plan='pro'`):**
  - Price / Availability: Pro is not officially launched as a paid plan yet — no price tag is shown (`Admin-Activated · Coming Soon`); promotion is done manually by an administrator at no charge and takes up to 3 business days [source: app/main.py, app/static/app.js, knowledge/gobull-knowledge.md].
  - Starting virtual paper balance: ₹1,00,00,000 (`10,000,000` / 1 Cr), automatically adjusted when upgraded [source: app/main.py, app/storage.py].
  - Unlocks unlimited Advanced Backtesting Lab, Strategy Builder legacy backtests & Automations, 7-Day Historical Market Replay, and Sarvam AI Assistant at **5 questions per hour** (configurable via `GOBULL_AI_MAX_REQUESTS_PER_USER_HOUR`, with external AI when enabled) [source: app/main.py, app/sarvam_assistant.py, app/static/app.js].
  - Admin can grant Pro for **30 days** (`plan_expires_at`, automatically reverting to `free` when expired) or **Lifetime** (no expiry) [source: app/storage.py, app/static/app.js].
- **Simulated Trading Fees & Slippage:**
  - **Main Equity/Option Paper Execution:** No brokerage, taxes, or slippage fees are deducted in `execute_order()` (`opening_fee_per_unit = 0`) [source: app/storage.py, app/risk_journal.py, PERSONAL_RISK_AND_JOURNAL_GUIDE.md].
  - **Futures Terminal (Demo):** Simulated fee is **0.02% (`0.0002`)** of notional per fill, simulated slippage is **2 bps** (`+2 bps` buy, `-2 bps` sell), and illustrative margin rate is **18% (`0.18`)** [source: app/futures.py, FUTURES_TERMINAL_GUIDE.md].
  - **Legacy Strategy Backtester (`app/strategy.py`):** Fixed **₹20** fee per side (₹40 round-trip) and **0.05%** (5 bps) slippage per side [source: app/strategy.py].
  - **Research Lab Backtester (`app/backtest_lab.py`):** Defaults to **₹20** fixed fee per side (configurable `0`–`₹10,000`), **0 bps** variable fee (configurable `0`–`500 bps`), **5 bps** slippage (configurable `0`–`500 bps`), and **0 bps** spread (configurable `0`–`500 bps`) [source: app/backtest_lab.py].
  - **7-Day Market Replay:** Simulates **0** fees and **0** slippage [source: app/replay.py, app/static/replay.js].

## 5. Account & Security
- **Password Hashing:** Passwords (minimum 8 characters) are hashed using PBKDF2-HMAC-SHA256 with a 16-byte random salt and 260,000 iterations, verified with `hmac.compare_digest` [source: app/storage.py, app/static/index.html].
- **Sessions & Cookies:** Browser sign-ins issue a 7-day `HttpOnly`, `SameSite=Strict` session cookie (`gb_session`, marked `Secure` in production) plus a `gb_csrf` cookie paired with an `X-GB-CSRF` header check on cookie-authenticated API writes [source: app/main.py].
- **Rate Limiting:** Login attempts are limited to 60/hour per IP and 8 per 15 minutes per email+IP; signups are limited to 5/hour per IP [source: app/main.py].
- **Role-Based Access:** The first user registered on a fresh database becomes `admin` (requiring `ADMIN_BOOTSTRAP_KEY` in production or when configured); subsequent signups are `user` [source: app/storage.py]. Admin routes require `role == 'admin'` [source: app/main.py].
- **Production Guards:** Setting `GOBULL_ENV=production` disables `/docs`, `/redoc`, `/openapi.json`, and self-service `/api/subscriptions/demo-upgrade`, requires `ADMIN_BOOTSTRAP_KEY` (>=24 chars) and HTTPS-only `CORS_ORIGINS`, and enables HSTS headers [source: app/main.py].
- **AI Privacy Controls:** Sarvam never sends your virtual portfolio, Trading Journal records, email, or credentials to Groq or Gemini; all portfolio and journal analysis runs locally in Python [source: app/sarvam_assistant.py, app/ai_providers/groq_provider.py, app/ai_providers/gemini_provider.py].
- **Database Persistence:** Supports local SQLite (`data/papertrade.db`) or PostgreSQL/Supabase (`DATABASE_URL`) [source: app/storage.py, .env.example].

## 6. Payments / Transactions (if applicable)
- **No Online Payment Gateway:** GoBull does not process real-money deposits, withdrawals, UPI, cards, or Razorpay/Stripe payments [source: README.md, app/main.py].
- **Manual Pro Activation Flow:** In the UI, Free users click **Request Access** on the Pro tier card and email `gobullinfo@gmail.com` using the ready-to-copy template; an administrator then activates Pro from the **Admin Panel** [source: app/static/app.js, app/main.py].
- **Development-Only Upgrade Endpoint:** `POST /api/subscriptions/demo-upgrade` unlocks Pro immediately only when `GOBULL_ENV` is not `production`; in production it returns HTTP `403` [source: app/main.py].

## 7. Common Questions (Q&A)
- **Q:** Does GoBull use real money or connect to a live stockbroker?
  **A:** No. GoBull is a virtual paper-trading simulator; no real funds, deposits, withdrawals, or live brokerage orders happen [source: README.md, app/static/index.html].
- **Q:** How much virtual balance do I start with?
  **A:** Free accounts start with ₹10,00,000 in main equity paper credits, plus separate ₹10,00,000 virtual wallets for the Futures Terminal and 7-Day Market Replay [source: app/storage.py, app/futures.py, app/replay.py].
- **Q:** What does the Pro tier include?
  **A:** Pro increases your main virtual balance to ₹1,00,00,000 (1 Cr) and unlocks unlimited Advanced Backtesting Lab, Strategy Automations, 7-Day Market Replay, and Sarvam AI Assistant (5 questions per hour) [source: app/main.py, app/sarvam_assistant.py, app/static/app.js].
- **Q:** How do I activate the Pro tier?
  **A:** Go to **Plans & Billing**, click **Request Access** on the Pro card, copy the pre-filled email template, and send it to `gobullinfo@gmail.com`. No payment or verification is required currently; manual admin activation takes up to 3 business days [source: app/static/app.js, knowledge/gobull-knowledge.md].
- **Q:** How many backtests can Free users run?
  **A:** Free users can run up to 2 strategy backtests per 30-day month on the Research Lab (`/api/lab/backtest`); legacy strategy backtests (`/api/strategies/{id}/backtest`) require Pro [source: app/main.py, app/static/app.js].
- **Q:** Why can't I short-sell stocks in the Equity Trading Terminal?
  **A:** Cash equity short selling is disabled in GoBull's simulator (`Equity short selling is disabled in this demo`) [source: app/storage.py, README.md].
- **Q:** Can I trade indices like NIFTY50 or SENSEX directly?
  **A:** No. Cash indices (`INDEX`) cannot be traded directly; you can trade equities or (in demo mode) synthetic index options and synthetic futures [source: app/storage.py, app/futures.py].
- **Q:** Why is the Option Chain unavailable when using live Yahoo research mode?
  **A:** Option trading and the synthetic option chain are disabled in `yfinance` mode because there is no verified live F&O price feed [source: app/market.py, app/storage.py, RESEARCH_MODE.md].
- **Q:** What order types are supported in Equity Trading?
  **A:** Market, Limit, and Stop trigger orders (`MARKET`, `LIMIT`, `STOP`) for `BUY` and `SELL`, with quantities from 1 to 100,000 (options must be multiples of lot size) [source: app/storage.py, app/static/order-ticket.js].
- **Q:** How do automatic Stop-Loss and Target brackets work?
  **A:** When opening a manual BUY equity order (or option order), you can attach Stop-Loss and/or Take-Profit levels; the backend checks latest quotes roughly every 12 seconds and submits a closing market order when the first level is triggered [source: app/storage.py, app/main.py, AUTO_EXIT_BRACKET_GUIDE.md].
- **Q:** Why can't I attach an automatic Stop-Loss/Target to a SELL equity order?
  **A:** Because equity short selling is disabled, automatic exit brackets on equities are only allowed on opening `BUY` orders [source: app/storage.py, app/static/order-ticket.js].
- **Q:** What is the difference between Demo mode and Yahoo (`yfinance`) mode?
  **A:** Demo mode uses deterministic synthetic prices and candles 24/7, while `yfinance` mode fetches delayed/personal-research Yahoo Finance quotes and historical candles and refuses fills if a quote is older than `YF_STALE_SECONDS` (default 180s) [source: app/market.py, app/yahoo_data.py, .env.example].
- **Q:** Why are some NSE stocks missing prices when I search for them?
  **A:** The search endpoint returns matching listings from the NSE equity directory without requesting quotes for every search result; prices load when you open a stock or add it to your watchlist [source: app/main.py, app/instrument_catalog.py].
- **Q:** How does the Futures Terminal differ from Equity Trading?
  **A:** It uses its own separate ₹10,00,000 wallet, supports 1 to 20 lots per order (max 20 open lots per contract) on 4 synthetic contracts (`NIFTY50`, `BANKNIFTY`, `RELIANCE`, `SBIN`), charges an illustrative 18% margin, 0.02% fee, and 2 bps slippage, and auto-settles at expiry [source: app/futures.py, FUTURES_TERMINAL_GUIDE.md].
- **Q:** How far back does 7-Day Market Replay go?
  **A:** It keeps only the last 7 calendar days in IST (today plus the prior 6 days) during regular market hours (09:15–15:29 IST) on `1m`, `5m`, and `15m` bars, and automatically deletes older data [source: app/replay.py, MARKET_REPLAY_GUIDE.md].
- **Q:** What is Market Academy and does it cost extra?
  **A:** Market Academy is an interactive learning module with 73 predefined simulated candlestick scenarios across 6 topics, indicator calculations, playback controls, and Guided/Observation modes; it is available to logged-in users without a Pro restriction [source: app/static/academy.js, app/static/academy-scenarios-1.js, app/static/academy-scenarios-2.js, app/main.py].
- **Q:** Does Sarvam give stock tips or tell me what to buy or sell?
  **A:** No. Sarvam refuses requests for real-market buy/sell/hold advice, stock picks, or price predictions, and only explains general trading concepts or summarizes your own virtual portfolio and completed Trading Journal trades [source: app/sarvam_assistant.py].
- **Q:** How many questions can I ask Sarvam per hour?
  **A:** Free and Pro users have a default limit of 5 questions per hour (configurable for Pro via `GOBULL_AI_MAX_REQUESTS_PER_USER_HOUR`) [source: app/sarvam_assistant.py, app/static/app.js].
- **Q:** How do My Risk Limits work?
  **A:** You can enable separate limits for Equity and Futures (such as max daily loss, max trade risk %, max open positions, max trades/day, max order notional, max gross exposure, max consecutive losses, and require stop-loss). They block new exposure-increasing orders that breach a rule, while always allowing you to close or reduce positions [source: app/risk_journal.py, PERSONAL_RISK_AND_JOURNAL_GUIDE.md].
- **Q:** Can I post messages or links in the Community tab?
  **A:** Only administrators can publish, pin, or delete plain-text announcements; regular members can join, react with one of 6 emojis per post, or leave the community [source: app/community.py, COMMUNITY_GUIDE.md].
- **Q:** How is my Trading Journal P&L calculated?
  **A:** Completed trades are matched automatically using FIFO (First-In, First-Out) lot accounting and separated between Equity and Futures [source: app/risk_journal.py, app/sarvam_assistant.py].

## 8. Limitations & What GoBull Does NOT Do
- **No Real Trading or Brokerage Integration:** Does not connect to Zerodha, Upstox, Dhan, NSE, BSE, or any real demat/bank account [source: README.md, app/static/app.js].
- **No Investment Advice or Signals:** Neither Sarvam, Strategy Builder, nor Market Academy provides SEBI-registered investment advice, stock tips, or future price guarantees [source: app/sarvam_assistant.py, app/static/academy.js].
- **No Email OTP or MPIN:** Signup does not verify email via OTP, and there is no 4-digit MPIN in the app (password reset uses a 15-minute reset token) [source: app/main.py, GOBULL_DESIGN_IMPLEMENTATION.md].
- **No Equity Short Selling or Live F&O Data:** Equity short selling is blocked; Option Chain and Futures Terminal use synthetic demo data only (`yfinance` disables options) [source: app/storage.py, app/futures.py, app/market.py].
- **Poll-Based Exits & Automations:** Pending orders, bracket SL/TP exits, futures exits, and strategy automations run on a ~12-second server polling loop while the server is awake; they do not execute tick-by-tick or while a host is asleep, and cannot protect against market gaps [source: app/main.py, AUTO_EXIT_BRACKET_GUIDE.md].
- **Single-Worker Background Design:** Running multiple Uvicorn workers duplicates periodic polling tasks [source: README.md, SECURITY_AUDIT.md].
- **Research Data Restrictions:** `yfinance` mode is for personal research only (not licensed for public commercial redistribution), intraday history is capped at ~59–60 days, and `EQUITY_L.csv` covers NSE main-board equities (not guaranteed for ETFs, SME, MFs, or BSE-only stocks) [source: app/instrument_catalog.py, app/backtest_lab.py, RESEARCH_MODE.md].
- **Community Restrictions:** No user-created posts, replies, DMs, images, or clickable links in Community [source: app/community.py].
- **Market Academy Scope (Phase 1):** Uses predefined deterministic OHLCV datasets only—no AI-generated or random scenarios and no order execution inside Academy [source: app/static/academy-engine.js, app/static/academy-scenarios-1.js].

## 9. Support & Contact
- **Pro Tier Access Email:** `gobullinfo@gmail.com` is listed on the **Plans & Billing** page for manual Pro tier activation requests (takes up to 3 business days) [source: app/static/app.js, knowledge/gobull-knowledge.md].
- **General Support & Bug Reports:** Email `gobullinfo@gmail.com`; support is provided within 24–48 hours [source: app/static/app.js, knowledge/gobull-knowledge.md].

## 10. GAPS & CONFLICTS
*(All previously identified gaps have been answered and resolved below.)*
- **Pro Tier Price:** Resolved — Pro tier is not officially launched as a paid plan yet, so no price tag is shown; promotion is handled manually by administrators (up to 3 business days, no payment or verification required).
- **Market Replay & Futures Terminal Access:** Resolved — Futures Terminal is open to Free users; 7-Day Market Replay is Pro-only.
- **Sarvam Hourly Limit:** Resolved — Default limit is 5 questions per hour.
- **Password Recovery:** Resolved — Implemented `/api/auth/forgot-password` and `/api/auth/reset-password` with 15-minute reset tokens and UI flow on the login screen.
- **Account Deletion:** Resolved — Implemented `DELETE /api/account` and **Settings → Danger Zone · Delete Account** UI flow.
- **Terms of Service, Privacy & Refund Policy:** Resolved — Hosted in-app under **Terms & Privacy** (`data-page="legal"` and login screen modal).
- **General Support & Bug Reports:** Resolved — Use `gobullinfo@gmail.com`; support is provided within 24–48 hours.
- **Outdated Docs vs. Live Code:** Resolved — Sarvam always describes the latest live code behavior and ignores outdated `.md` guide statements.
