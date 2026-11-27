# GoBull source-code security review and hardening — 26 November 2026

**Status: hardened development build; NOT certified production-secure.**

Scope: inspected the most recent complete GoBull archive's Python/FastAPI routes, SQLite authentication/storage, admin role handling, orders/brackets, futures, risk controls, replay, journal, community, RSS integration, web-socket flow, frontend session storage, dependencies and container entrypoints. Static grep-based scans were used for dangerous dynamic execution, SQL string interpolation, direct network fetches and HTML insertion sinks. Tests included real FastAPI TestClient calls. This is **not** a penetration test, dependency-CVE audit, production deployment test or third-party infrastructure assessment.

## High-impact findings and remediation

| Area | Before | Change in this edition | Residual risk |
|---|---|---|---|
| First-account administrator | First anonymous signup instantly became admin | In production, startup requires a 24+ character `ADMIN_BOOTSTRAP_KEY`; first registrant must supply it. SQLite transaction still ensures one initial admin. | Compromised/leaked setup key; no admin MFA. |
| Browser session theft | Bearer token persisted in `localStorage` | Browser now authenticates via 7-day HttpOnly, SameSite=Strict session cookie, Secure in production; JS no longer saves tokens. Existing external bearer-token API clients still supported. | XSS can make authenticated requests, though it cannot directly read the HttpOnly token. |
| Cross-site request forgery | No CSRF guard on browser mutations | Matching `gb_csrf` cookie + `X-GB-CSRF` request header required for cookie-authenticated writes, cross-origin browser requests blocked. | Cookies and CSRF depend on same-origin deployment; external frontend needs redesign. |
| Credential guessing | No general login throttling | SQLite-backed rate limiting keyed by client IP and email; registration throttling, generic invalid-credentials errors. | IP-based throttling requires proper configuration behind shared proxies; no CAPTCHA/MFA/abuse service. |
| Frontend injection | Dynamic HTML templates throughout the app | Added strict script CSP (`script-src 'self'`), clickjacking protection and MIME sniffing guard. Existing `esc()` helpers generally encode text. | Full sink-by-sink DOM-XSS proof and automated browser fuzzing still outstanding. Inline CSS is permitted. |
| Public debugging surface | `/docs` and OpenAPI exposed by default | Disabled docs/OpenAPI in production. | Other endpoints remain discoverable by design. |
| Cross-origin requests | CORS configured through env, no prod guard | Production requires explicit trusted HTTPS `CORS_ORIGINS`, no wildcard. | CORS alone does not enforce authentication. |
| Backtest resource exhaustion | Computational workloads may continue beyond API timeout | 2 concurrent backtests per process and per-user rolling use throttle. | In-flight timed-out work cannot be killed; separate worker queue needed at scale. |
| Market WebSockets | Authenticated, but no admission cap | Limited active connections per worker to 100; WebSocket cookie auth, allowed Origin check, 30 symbol limit retained. | Distributed/global IP rate limits and connection load testing not implemented. |
| Deployment privileges | Docker previously ran root | Docker runs as unprivileged UID 10001 by default and fails closed on missing production secrets. | SQLite bind mount must be writable by UID 10001, and TLS/reverse proxy must be set up externally. |
| Virtual portfolio separation | Many account-related queries scoped by user ID | Preserved user-scoped SQL and transaction-based order/risk controls; existing permission regression tests retained. | Business-logic penetration testing, racing/restart/duplicate-worker cases not exhausted. |

## Existing controls confirmed in source

- Password hashes use PBKDF2-HMAC-SHA256, random 16-byte salts and 260,000 iterations.
- Opaque random session token hashes are stored in SQLite; tokens expire in 7 days and logout revokes the current token.
- `current_user()` protects the API routes; critical admin routes validate role on the server.
- Community post creation, editing/pinning and deletion require an admin; regular member replies/posts are not exposed.
- Trader-specific queries for orders, replay, portfolio, journal and risk settings carry user identifiers and/or per-user access checks.
- SQL uses bound parameters for user inputs in inspected modules. No direct `eval()`, `exec()` of user input or shell execution found in application modules.
- Automatic exits and risk gates are applied server-side in SQLite transactions.
- News feed links are restricted by the RSS parser to expected source domains; content is reduced to short text previews.
- No trading API for real broker orders exists. Futures data remains synthetic.

## Testing performed

- `python -m pytest -q`: **52 passed** with installed dependencies in the analysis environment.
- Additional regression tests verify browser cookie auth, CSRF failures and successes, cross-origin mutation blocking, HTTP security headers, logout, first-admin setup secret and subsequent-user role isolation.
- Python files compiled successfully; web browser UI, live market-data availability, credential stuffing under real traffic, full load testing and remote security scans were NOT performed.

## Must-do before any public launch

1. Run HTTPS through a correctly configured trusted reverse proxy. Set `GOBULL_ENV=production`, a random `ADMIN_BOOTSTRAP_KEY` (>=24 characters), and `CORS_ORIGINS=https://YOUR-REAL-DOMAIN` via secret environment values. Never use a wildcard. **Do not expose local-development mode to the public Internet.**
2. Ensure `data/papertrade.db` is private, writable only by the application account and persists across restarts. For the production Docker image the database bind-mount directory must be writable by UID 10001. Encrypt storage/backups and test restore procedures. Retain replay-related snapshots no longer than the user's stated seven-day period unless consent and policy say otherwise.
3. Introduce verified email ownership, secure password recovery, session/device management and admin MFA (ideally passkeys/TOTP). The current first-admin password alone is not sufficient for public operations.
4. Run dependency vulnerability scans (`pip-audit`/OS image scanner), pin reviewed versions and create lockfiles, plus automatic dependency upgrades and secret scanning in CI. Current `requirements.txt` uses version ranges.
5. Deploy perimeter controls: DDoS/WAF/bot detection and globally coordinated rate limiting (not just per-process/IP), logging/alerting, regular access review and abuse monitoring. Treat production trade, admin and AI routes as high-risk.
6. Run authenticated pentests covering IDOR on ALL object routes, websocket session fixation, workflow authorization, DOM XSS, CSRF, SQLi, session reuse/revocation, financial ledger invariants and racing multiple concurrent users.
7. Move SQLite to a managed database and move background workers to a durable job queue with idempotency and singleton/distributed locks before multiple replicas, high traffic or 24/7 automated trading. Test crash/restart/recovery.
8. Verify legal and licensing terms for Yahoo, NSE/BSE, market-data redistribution and publicly offered virtual stock trading. Security measures do not resolve regulatory restrictions.

**Never claim the application is hacker-proof. Security is layered and requires ongoing testing, monitoring and maintenance.**
