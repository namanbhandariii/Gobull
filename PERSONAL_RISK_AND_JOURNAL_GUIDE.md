# GoBull: Personal Risk Controls + Trading Journal

## What's new

Two additional menu items: **My Risk Limits** and **Trading Journal**. These features use the existing SQLite database, login and per-account authorization. All transactions remain virtual.

### User-controlled risk rules

- Every user has their **own** saved settings. Equity and synthetic futures settings are **independent**.
- Risk checks start **disabled** for each account. Enable them on **My Risk Limits** and save.
- Set any numeric limit to **0** to disable just that limit. No administrator-defined global loss or trade limits are imposed by this module.
- Optional rules: daily realised-loss amount, maximum entry-to-stop loss percentage of virtual cash, maximum simultaneous symbols, daily count of exposure-increasing fills, maximum new-order notional, maximum gross position exposure, consecutive losing closing portions, and whether opening orders must have a stop-loss.
- Server-side controls apply before **exposure-increasing fills**, including limit/stop orders when they become eligible. They never block a reducing or closing transaction. Existing orders are not automatically cancelled when settings change; they are validated again when they attempt to fill.
- Each market scope (equity or futures demo) uses a separate virtual wallet. Futures are synthetic, and initial margin calculations are illustrative.
- Daily counts reset at midnight Asia/Kolkata. Daily-loss rules measure **realised** P&L only. They do **not** automatically liquidate a portfolio after reaching a limit. Floating P&L and intraday maximum drawdown are not used for automatic loss-limit gating.
- Trading with an entry stop-loss does not guarantee the actual simulated exit price; quote delay/gaps can produce a larger loss.

### Journal

- An open entry fill creates an open journal lot. A closing fill automatically generates one or more closed journal entries. Both equity and synthetic futures are captured; bracket-triggered exits and demo futures expiry settlements are captured too.
- Quantities are matched in entry-time order for auditability, but closing P&L uses the simulator's **average-cost accounting** so the journal agrees with the existing virtual account ledger. Each partial close may produce multiple journal rows.
- Users can save setup, emotion, tags and free-text notes for each closed entry.
- Analytics: net realised P&L, win rate, average outcome, profit factor and maximum observed drawdown based on **up to 250** most recent journal records.
- Trade journal records are kept until the user/account data is deleted. They are **not subject to the 7-day Market Replay retention**, which only concerns historical replay tables.
- Trades from before this upgrade are **not reconstructed in bulk**. When a pre-upgrade position closes, its missing entry is labelled `legacy_unverified` and lacks an original entry timestamp. Cost basis is based on the position's recorded average price.
- Equity transaction costs are **not currently modelled** by the existing execution engine; equity journal fees are therefore 0. Futures demo fees are modelled using illustrative rates.

### Installation

Extract the complete ZIP, then run `start.bat` (synthetic data) or `start-yahoo-research.bat` (personal research mode). Database tables are added automatically during startup. **Back up your existing `data/papertrade.db`** before replacing code, and carry that file into the newly extracted app's `data` folder to preserve your accounts. Do not replace it with an empty database.

### Testing

Run `python -m pytest -q`. The new regression suite tests account isolation, risk bypass for position exits, daily loss blocking, position sizing, futures costs, FIFO quantity bookkeeping and API authorization. Browser presentation and live market-data availability are not independently verified.

### Important limits

The full application still requires a security review, hardened sessions and persistent hosting before public deployment. These self-set risk limits are for learning and do not provide broker/exchange risk guarantees. Continuous automation and protective exits require a running backend.
