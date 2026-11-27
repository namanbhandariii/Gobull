# GOBULL — Historical Market Replay (7-day retention)

## What it does

Open **Market Replay** from the Strategy Lab sidebar, select a recognised NSE equity/index, a date in the last seven **IST calendar days**, and an interval (1m/5m/15m). Click **Start replay**. Replay reveals one complete historical candle at a time. Play, pause, step and speed controls operate without showing future candles. Place virtual market, limit and stop orders and review a separate replay wallet, P&L and order log. Saved sessions can be reopened while the selected historical date is within the window.

**Candle mechanics:** the first displayed candle is already completed; the replay clock is its *closing* time. Submitted orders cannot execute before the next candle. Market orders fill at the next candle's open; limit orders fill at the limit price or a better opening price when the whole bar crosses the limit; stop orders fill at the trigger or a worse opening price. Execution at historical prices is a simplified educational model: no actual order book, commissions, spread/depth, partial fills, exchange holidays or real options contract replay. The platform does not claim tick-by-tick accuracy. Since a historical 1-minute candle has no known tick order, only one-side orders are supported and there is no intrabar stop-vs-target assumption.

## Seven-day automatic expiry

- **Definition:** the current Asia/Kolkata calendar date **plus the preceding six dates**. Example: on 25 Nov, keep 19–25 Nov; at 00:00 IST on 26 Nov, 19 Nov expires.
- **What is deleted:** `replay_candles` for expired dates; `replay_sessions` whose replay day expired; and their `replay_orders` (via foreign-key cascade). This includes replay history/backup cache, virtual replay wallet state and results for the expired day.
- **What is NOT deleted:** your regular paper-trading accounts, login credentials, live/demo portfolios, orders, strategies, backtest runs, news, stock directory, or *your own database backups*. The retention task must never delete unrelated files.
- **When:** on each backend startup and once after each Asia/Kolkata midnight while the app stays running. If the app is shut down at midnight, cleanup runs at next startup. A session pointing to an expired day is immediately rejected even if cleanup has not run yet.
- **Free hosting warning:** scheduled deletion requires a running backend. Render Free can sleep; the startup cleanup serves as catch-up, but its nonpersistent local filesystem is unsuitable for durable user data.
- Cached historical candles only cover days that users have requested. We do not automatically download and store the whole NSE market or guarantee that Yahoo Finance supports every instrument/day. In demo mode all candle values are clearly synthetic.

## Testing

Use `python -m pytest -q`. The replay test suite covers time-window boundaries, deletion and cascade, normal-account preservation, order deferral and user isolation. Live Yahoo data retrieval and GUI rendering need testing on a network-connected machine.

## Research data rights

The yfinance source is for personal research only; no Yahoo commercial redistribution licence is included. Use an appropriately licensed provider for public commercial market-data distribution.
