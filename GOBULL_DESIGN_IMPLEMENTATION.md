# GOBULL — design implementation notes

This edition applies the supplied **GOBULL mobile design.pdf** design system to the existing FastAPI + SQLite application. Source of truth: 17-page PDF supplied by the user.

## Implemented
- GOBULL visual identity, gold brand accent, midnight/indigo dark palette, pearl light palette, Bricolage Grotesque and Instrument Sans fonts (online fonts with local fallbacks).
- 390px mobile-first layouts, persistent bottom navigation (Home, Watchlist, Portfolio, News, Sarvam, More), tablet/desktop sidebar layout.
- Redesigned login/signup appearance (existing email + password flow and first-user-admin rule retained).
- Portfolio-value Home layout; market-index rail; movers (gainers/losers); stock watchlist previews.
- Dedicated searchable watchlist and stock-detail views; virtual equity order review sheet with quantity, market/limit/trigger types.
- Portfolio total/realised/unrealised P&L and position list.
- Corporate-action news and backtesting pages retain their established functionality with the new palette.
- Persistent light/dark/system preference in Settings.
- Sarvam-branded educational FAQ demo.

## Current technical limitations — not falsely represented as implemented
- Email OTP verification, password recovery, and 4-digit MPIN depicted in the PDF need a real email provider, secure verification endpoints, lockout and recovery flows. The existing email/password login remains in place.
- Sarvam is a **local educational demo**, not connected to an AI provider.
- No real historical portfolio equity curve is available; the Home sparkline is explicitly labelled as a **market-reference** trend, NOT portfolio history.
- Advanced backtest, option chain, and administrative layouts are visually themed but have not been rebuilt as exact screen-level reproductions: they are outside the mobile PDF's primary specified views.
- Market-cap, P/E and some fundamental values are labelled unavailable instead of invented. Data can be synthetic or delayed Yahoo research depending on selected start script.
- Desktop browser-based visual regression could not be completed in this environment; API tests and JavaScript syntax checks passed.

## Run
1. Keep your current `data/papertrade.db` safe if upgrading from another release.
2. Extract this folder. On Windows, run `start.bat` for synthetic mode or `start-yahoo-research.bat` for personal Yahoo research.
3. Visit `http://localhost:8000`. Register first on a fresh database to become admin.

The existing SQLite schema and APIs were retained. No real brokerage orders are connected.
