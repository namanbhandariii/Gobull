# YFinance personal research mode

## Quick start

- Windows: double-click **start-yahoo-research.bat**.
- macOS / Linux: run `bash start-yahoo-research.sh`.
- Alternatively set `MARKET_DATA_MODE=yfinance` before starting the server.
- Standard `start.bat` / `start.sh` stays in **synthetic demo mode**.
- Install dependencies (including yfinance) with `pip install -r requirements.txt`.
- Open http://localhost:8000, register, and use the terminal.

## How this works

- Backend tries `yfinance.AsyncWebSocket()` for a **limited set of Indian equity and index ticker symbols**, and reconnects after errors. A separate low-frequency historical-candle poll provides last observed closes when streaming does not cover a symbol; these are identified as `yahoo_historical_close` and are not real-time ticks.
- `/ws/market` is an authenticated first-message WebSocket endpoint for dashboard updates.
- `/api/market/status` reports feed and connection state.
- `/api/market/quote/RELIANCE` returns the last **received** quote, with source, age, and stale flags.
- `/api/market/candles/RELIANCE?timeframe=5m&count=200` fetches Yahoo historical candles via `yfinance.Ticker.history`, caches for 60 seconds; Yahoo can restrict intraday history.
- The market order simulator refuses to fill without a recent received quote. Stale/unavailable quotes are NEVER secretly replaced by synthetic prices.
- The paper portfolio shows the last available quote, or the entry price when unavailable, with `stale: true` on the affected positions. Such valuations are not live.
- Synthetic option chain is **disabled** in research mode, because Yahoo does not provide reliable listed NSE option contracts.
- Yahoo streaming coverage and timestamps are not guaranteed, especially for `.NS` and index symbols; verify each instrument from the status and quote responses. **WebSocket support does not guarantee live Indian exchange prices.**
- Research-mode backtesting uses Yahoo historical candle data. Automation can evaluate historical candles but only fills virtual trades on fresh received quotes. It is not an exchange-grade algorithmic system.

## Data licensing / limitations

**PERSONAL RESEARCH ONLY.** Yahoo Finance / yfinance does not grant a license to commercially redistribute quotes to thousands of users. Do not deploy research mode as a public paid service without obtaining suitable rights from the data owner. Live price feeds may be delayed, stale, rate-limited, blocked, or empty. Historical candles can contain gaps. The app only simulates orders; it never connects to a real broker.

The `MARKET_DATA_MODE=demo` default remains safe for a publicly accessible synthetic-only prototype.

## Deploying a properly licensed production feed

Implement an adapter conforming to `market.quote`, `market.price`, and `market.candles`, include source/market timestamps and stale checks, and obtain exchange/vendor redistribution rights. Do not use Yahoo as the public data backend.
