# GOBULL order ticket — Buy/Sell review card

- Buy/Sell from stock details or trading terminal now opens a responsive order card.
- Choose side, CASH or an already selected F&O option contract, integer quantity, and MARKET/LIMIT/STOP trigger.
- Review estimated virtual order value, available funds, and all input details before confirming.
- Only **Confirm virtual buy/sell** calls the authenticated `/api/orders` endpoint. The backend remains authoritative for order validation, buying power, and fills.
- Closing the card or using Edit does not submit any order.
- **Planned stop-loss and planned target are NOT automatic exit orders in this version**. The card explicitly labels them as planning references, and they are not sent to the backend. Use the existing STOP trigger order type for an actual pending stop order. Server-side OCO/bracket support would require an additional feature.
- CASH/F&O tabs reflect the selected instrument. The F&O tab is not clickable for a cash equity. To trade an option, select its contract from the Option Chain. Yahoo research mode does not offer verified F&O fills.
- Works on desktop and mobile; dark and light themes use existing CSS tokens.
- The app remains a virtual-only research simulator.
