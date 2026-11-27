# GOBULL — Dashboard Search + Daily Trading Perspective

## What's new

- A clearly visible NSE stock-search field is the first section on the Home dashboard, before the portfolio hero.
- The search calls the existing authenticated `/api/market/instruments?q=...` endpoint. Select a suggestion to open the stock detail page. The official NSE equity directory must be successfully synced to cover all available symbols.
- A high-contrast GOBULL daily perspective panel appears directly under search, using the existing dark/light theme and prominent gold accent.
- The daily text changes at **00:00 IST (Asia/Kolkata)** without a refresh while the tab stays open. It also checks the date whenever the tab becomes visible or Home renders again.
- The quote rotation is deterministic by Indian calendar day and contains original educational trading-discipline copy; no external quote service, credentials, database updates or background worker are required.

## Notes

- The quote is educational text, not a trade signal or investment recommendation.
- The daily quote is **not** market data and has nothing to do with market open/close.
- Search results reflect the instruments already imported into the SQLite directory. Searching does not guarantee Yahoo price availability.
- If the service is not running or the NSE directory isn't synced, the search displays a readable unavailable/empty message.
- All existing trading, automatic SL/Target OCO, replay, community, dashboard cards and other features are unchanged.

## Files

- `app/static/dashboard-top.js`: Search and calendar-day rotation.
- `app/static/dashboard-top.css`: Responsive visual design.
- `app/static/index.html`: Loads the new assets after the existing GOBULL frontend.

## Verification

- `node --check app/static/dashboard-top.js`
- `python -m pytest -q`
- In the browser, check the Home layout at desktop and mobile widths, search after directory sync, and the date rollover in IST.
