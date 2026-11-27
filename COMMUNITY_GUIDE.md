# GOBULL Community — announcements-only

A new Community entry is available in the desktop sidebar (on narrow screens, open **More**). The section follows GOBULL's navy/indigo/gold visual system and light theme.

## User flow
- Any authenticated user can view announcements and choose **Join community** or **Leave**.
- Joined members can react with one of six fixed emojis. One reaction per user per post, editable or removable. Users **cannot** create posts, reply, upload media, or send DMs.
- Administrators can publish plain-text headlines (1–140 chars) and bodies (1–3000 chars), pin/unpin posts, and permanently delete posts.
- Existing first-user-admin registration remains unchanged; no extra passwords or roles are created.

## Security model
- Every API endpoint requires the existing bearer session. Mutations check privileges on the **server**, not just in UI.
- New tables: `community_members`, `community_posts`, `community_reactions`, `community_rate_events`. Foreign keys, transaction boundaries, one-reaction-per-member constraint, audit entries for post moderation, and mutation rate limits are present.
- Input is strictly length validated and member reactions are enum restricted. There are **no** user-supplied HTML renderers, image uploads, external link embeds, Markdown interpreters, or member text fields. The frontend HTML-escapes all user-editable content.
- No existing trading/account tables are modified. All tables are automatically created at app start.
- Admin posts are limited to 20/hour; reaction changes to 25/minute per user; membership changes to 6/hour per user; moderation operations to 30/hour per admin.
- The feature is local SQLite and HTTP-based; members use **Refresh** to fetch new announcements. It is not push notification/realtime yet.

## API
- `GET /api/community?page=0&limit=20` authenticated feed, with counts and user's current reaction.
- `POST /api/community/join`, `POST /api/community/leave` authenticated.
- `POST /api/community/posts` admin only; `DELETE /api/community/posts/{id}` admin only.
- `PUT /api/community/posts/{id}/pin` admin only.
- `PUT /api/community/posts/{id}/reaction` joined members only; send `{"emoji":"👍"}` or `{ "emoji":null }` to remove.

## Production checklist (not yet satisfied by the wider app)
The existing app stores bearer sessions in browser localStorage and is a development MVP. Before a public commercial launch, move to HttpOnly SameSite secure cookies with CSRF protections; enforce TLS, abuse protection on login/signup, admin MFA, security response headers compatible with existing code, account verification, production monitoring, backups, and independent penetration testing. **No application can be guaranteed fully secure.**

Test with `python -m pytest -q`.
