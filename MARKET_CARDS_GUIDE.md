# GOBULL — Dashboard market cards

Three cards were added to the opening GOBULL dashboard, styled after the supplied screenshot:
- Daily Top Gainers / Losers (previous-session close to latest-session close)
- Best / Worst Sector Performer This Month (latest close vs preceding month-end close)
- 52-Week High / Low (observed daily high or low equals rolling 365-calendar-day extreme; requires at least 150 daily sessions)

Data source: yfinance **personal research only**. The backend runs a bounded, asynchronous-on-first-request refresh that caches the report for 60 minutes. There are no fabricated fallback rankings. If Yahoo is blocked, cards display an availability message.

**Important coverage limitation:** the default basket has 35 equities and 8 sector index tickers, and some Yahoo ticker symbols may be unavailable. The rankings and counts are explicitly *sample-based*, not NSE-wide. Names and coverage are shown in the UI. An exchange-wide list needs an authorised comprehensive market feed or officially licensed daily exchange files.

Yahoo daily history means rankings are based on the most recently available daily candle, not guaranteed intraday real-time prices. Market closures retain the last available session's values.

Route: `GET /api/market/insights` requires login and returns `status`, `stale`, and `data`.

To test: run `python -m pytest -q`. Deployment and Yahoo access must be validated separately.
