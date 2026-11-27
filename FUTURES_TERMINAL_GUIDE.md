# GoBull Futures Terminal — Free Development Edition

## What is built

This adds a dedicated Futures Terminal, accessible in the left sidebar and mobile **More** menu. It does not modify the existing equity orders or portfolios.

- Virtual long/short futures trading in a **separate ₹10,00,000 demo futures account**.
- Distinct synthetic futures contracts by underlying and illustrative expiry month.
- Contract selector, indicative lot sizes and virtual quote refresh (~5 seconds).
- Backend-driven order fills, virtual slippage (2 bps), illustrative fees (0.02% of notional per fill) and **illustrative 18% initial margin**.
- Atomic SQLite wallet and net-position accounting, long and short P&L, weighted average entries, cross-through reversals and virtual margin checks.
- Optional stop-loss and target protection on open orders, with OCO-type closure checked approximately every 12 seconds **while the FastAPI backend is running**.
- Order history, open positions, explicit price provenance, and a single confirmation prompt before virtual orders.
- Illustrative auto cash-settlement for any simulated contract that passes its demo expiry.
- Supports all existing account logins and first-user admin designation; no new database or paid service required.

## The essential limitation

**This is not a real-time NSE futures feed.** The futures prices shown are deliberately synthetic and independent of the yfinance equities feed. There is no reliable legally redistributable, complete, free real-time NSE futures price feed built into the application. The demonstration contracts, expiries and lot sizes are NOT authoritative NSE terms.

A truly market-based futures terminal requires exchange/broker-sourced instrument keys, actual live contract quotes and data-use permissions. The app intentionally does not infer a futures price from a spot quote or silently present imaginary data as exchange prices.

For subsequent production work, add a licensed data adapter at the server layer and a regularly refreshed exchange contract directory. Official guidance:
- NSE derivative contract file: https://www.nseindia.com/all-reports-derivatives
- NSE margins: https://www.nseindia.com/static/products-services/equity-derivatives-margins
- Upstox instrument master: https://upstox.com/developer/api-documentation/instruments/
- Upstox Market Data Feed V3: https://upstox.com/developer/api-documentation/v3/get-market-data-feed/

## Starting

On Windows, extract ZIP; run `start.bat` for entirely synthetic demonstrations or `start-yahoo-research.bat` for equity Yahoo research. **The Futures Terminal always remains synthetic in both cases.** Open http://localhost:8000, log in and select **Futures Terminal**.

The app creates futures-specific SQLite tables automatically on startup in the existing `data/papertrade.db`. Preserve that file when upgrading the app if you want to retain existing trades and accounts. Do not replace an existing SQLite database with a bundled demo database.

## Testing and honest limitations

Run `python -m pytest -q`. Futures backend and HTTP-route tests cover contracts, price provenance, long/short trading, user isolation, margin validation, stop/target protection and OCO auto exits. Browser testing is not guaranteed by those tests.

Not yet included: licensed live contract prices, authentic exchange lot sizes and calendar, official SPAN/exposure margin, actual bid/ask liquidity, partial fills, Indian statutory charge calculation, authenticated futures WebSocket from a broker, physical delivery of stock futures, detailed exchange holiday handling or 24/7 always-running server guarantees. For a public subscription platform, these are critical requirements, as are data redistribution permissions and legal review.
