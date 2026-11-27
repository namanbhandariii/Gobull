# GOBULL automatic SL / target (OCO) — simulation

The manual Buy/Sell order ticket now submits optional `stop_loss` and `take_profit` prices to `POST /api/orders`. These are **backend-managed exit instructions**, not cosmetic inputs.

## Lifecycle

- Every order starts as `PENDING` or fills immediately depending on entry order type.
- An entry with protective levels creates a `WAITING` bracket. It becomes `ACTIVE` only after the entry fills, using the actual simulated fill as the reference price.
- If a pending entry later fills at a price that would invalidate the protection, **the entry is rejected instead of being executed without protection**.
- Every ~12 seconds (while the server is running) a background task inspects **fresh available quotes** for active brackets. For BUY entries, SL is triggered when price <= stop and TP when price >= target. For short-option SELL entries, inverse comparisons apply.
- The first eligible observed trigger creates **one reduce-only virtual exit** for the remaining protected quantity. SL has priority if both could be true in a price observation. Once an exit fills, the bracket closes and its other trigger is no longer eligible (OCO).
- Manual closing/reversal adjusts or cancels outstanding brackets so they cannot close more units than the actual position.
- Cancelling a pending entry cancels its waiting bracket. An authorised user can also cancel an active/waiting bracket without cancelling the position (`POST /api/brackets/{id}/cancel`).
- `GET /api/brackets` shows the user's brackets, exit reasons, statuses and exit-order IDs; all operations require authenticated ownership.

## Limitations

- **Tick-observed**, not an exchange stop order. Worker interval and Yahoo delays can miss a threshold touch, and gap exits fill at an observed market price rather than the precise threshold.
- The backend must be continuously running. Render Free sleeping means automatic exits will **not** run while asleep.
- The current simulator does not model genuine bid/ask depth, partial fills or complete Indian charges.
- Yahoo data can be delayed or stale. Explicitly stale quotes are skipped. Demo mode uses simulated prices.
- Long equity protective orders are supported on opening BUY entries; opening short equity positions are not supported. Short-option entries can have protective levels in synthetic demo mode. Closing orders should not have a new bracket attached.
- This feature is **not a real broker order** and provides **no guaranteed loss limit**. This is an educational virtual simulation.

## Quick test

`python -m pytest -q`

New tests cover automatic stop and target exits, one-cancels-other behaviour, manual reductions, pending fill activation, rejected price gaps, cancellations, and stale quotes.
