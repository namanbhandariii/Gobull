# TradePilot Quant Research Lab — v1.0

## Access

Sign in to the app, go to **Plans & Billing**, activate the free **Pro Demo** tier, and select **Backtesting** from the sidebar. No real payment is collected.

The new backtest lab is distinct from the pre-existing EMA/RSI strategy generator. The original API remains for compatibility. The new API is `POST /api/lab/backtest` and requires the existing login token and Pro Demo status.

## What is implemented

- Visual multi-parameter entry rules: EMA, SMA, Wilder RSI, close, volume and ATR; AND/OR combinations of up to six rules.
- Long/short/both directions with simple isolated short accounting (not Indian exchange margin or real short-sale eligibility).
- RSI, candle body and relative volume filters; fixed stop/target, optional trailing stops, signal exits.
- Transaction-cost assumptions: flat fees, variable basis points, slippage and bid/ask spread.
- Bar-by-bar execution: signals at candle **t-1** close, simulated entry at **t** open; gap-aware stop/target; stop-loss priority when a bar touches stop and target; no same-entry-bar stop execution; trailing stops use prior completed high/low.
- Portfolio equity, total return, CAGR, max drawdown, win rate, profit factor, Sharpe, Sortino, Calmar, expectancy, average win/loss, exposure and trading journal.
- Holdout train/test split, optional bounded EMA/SMA optimization using training data only; holdout results reported separately. A single split is supported, not repeated rolling walk-forward cycles.
- SHA-256 fingerprint of the consumed candle dataset, settings and diagnostics in JSON API output, and CSV export of completed trades.
- No silent fallback: Yahoo research requests use Yahoo data, DEMO requests use synthetic candles prominently labelled as such.

## What is NOT implemented and must not be implied

- No guaranteed **correct live-market returns**, tick-by-tick fills, level-2 depth, latency, spreads inferred from the market, partial fills, or exchange-grade execution. OHLC cannot determine which of a stop and target was touched first; the engine assumes stop-first.
- No NSE/BSE certified or licensed historical database. Yahoo's data is for personal research; certain data may be missing, inaccurate, split-affected or stale.
- No options/F&O historical expiry-specific data, option-chain backtesting, exchange-sanctioned short selling or futures margin/mark-to-market. Index backtests are **hypothetical price exposure**, not tradeable cash-index orders.
- No point-in-time NIFTY 50 membership, portfolio baskets, sector rebalancing, stock corporate action/dividend cash credit, borrowing fees, financing costs, corporate action adjustment reconciliation, tax engine or mandatory regulatory fee presets.
- No broker-grade concurrency/load testing, extensive independent financial verification or professional model validation. No guarantee of future returns.
- No historical run database persistence in this version; the new lab retains the last result in the current browser session only and offers trade CSV export. The old backtest history remains untouched.

## Indicators and performance formulas

- EMA: `EMA_t = 2/(n+1) * Close_t + (1-2/(n+1))*EMA_(t-1)`; values withheld until n samples.
- SMA: arithmetic rolling mean of n observations.
- Wilder RSI: first average gain and loss from n close-to-close differences; subsequently `avg_t = ((n-1)*avg_(t-1)+current)/n`. `RSI = 100 - 100/(1+avg_gain/avg_loss)`; returns 50 for completely flat market, 100 when no losses, 0 when no gains.
- ATR: `TR = max(High-Low, |High-prevClose|, |Low-prevClose|)`; Wilder smoothing after n TR observations.
- Net equity: virtual cash + marked holdings (or secured short cash + marked short exposure), including model fee/slippage impacts.
- Net return: `(ending equity / starting equity - 1)*100`.
- Max drawdown: `max(1 - equity_t / max_{s<=t} equity_s)*100`.
- CAGR: `(ending equity / starting equity)^(365.25/elapsed calendar days)-1` (meaningful only for sufficiently long intervals).
- Sharpe: `mean(daily equity returns)/sample_std(daily equity returns)*sqrt(252)` with risk-free rate 0; null for zero volatility / insufficient observations.
- Sortino: `mean(daily equity returns)/sqrt(mean(min(0,r)^2))*sqrt(252)` with minimum acceptable return 0; null for zero downside deviation.
- Profit factor: sum positive closed-trade net P&L / absolute sum negative closed-trade net P&L; null if no losses (separately marked unbounded if some wins).
- Win rate: profitable completed trades / all completed trades * 100.
- Calmar: annualized percentage CAGR divided by percent max drawdown; null for no drawdown.
- A position still open at the test end is marked to market and is not deceptively counted as a completed trade. No end-of-test forced exit or exit brokerage charged.

## Data source warning

The default DEMO generator has only ~900 candles and is **not representative of markets**. Daily Yahoo history can span longer ranges but availability varies; intraday Yahoo history is generally limited to the most recent 60 days. The app will show a clear error if history is unavailable. You can switch research mode using the existing `start-yahoo-research.bat` script. Yahoo Finance data usage rights do not cover public commercial redistribution by default.

## Scientific caution

An in-sample optimal parameter can easily be overfit. Always inspect the independent out-of-sample split and, before real-money decisions, obtain licensed point-in-time data, model real exchange costs/constraints and independently validate the calculation and execution model. This tool only simulates hypothetical P&L and is not investment advice.

## Engineering

Run `python -m pytest -q` from the extracted project root. `tests/test_research_lab.py` covers indicators, data validation, double-entry P&L checks, next-open signal timing, training split, and parameter selection. More adversarial tests and independent cross-checks are still required.

Research documentation used to inform implementation:
- https://kernc.github.io/backtesting.py/doc/backtesting/backtesting.html
- https://vectorbt.pro/features/backtesting/backtest-realism/
- https://ranaroussi.github.io/yfinance/reference/yfinance.price_history.html
- https://www.nseindia.in/static/products-services/equity-derivatives-securities-transaction-tax
