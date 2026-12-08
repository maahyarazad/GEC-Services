# Contract: Push device endpoints

Both routes live in `routes/push.js` under `/api/`, so they already require a signed-in **full-tier** admin (cookie `a-usr`); no extra auth code. Responses follow the existing `{ status, message }` style.

## POST /api/push/devices
Register or refresh this browser.

Request body (JSON):
```json
{ "fid": "dQw4w9WgXcQ_3k2x-Abcd" }
```
- 200 `{ "status": true }`: row inserted or updated (`last_seen_at` refreshed, `last_error` cleared).
- 400 `{ "status": false, "message": "Invalid fid" }`: missing, not a string, longer than 128 characters or has characters outside `[A-Za-z0-9_-]`.
- 401 / 403: not signed in, or not full tier (from the `/api/` gate).
- 500 `{ "status": false, "message": "Server error" }`.

Side data taken from the request, never from the body: `req.user.email` (may be absent), `User-Agent` header.

## DELETE /api/push/devices/:fid
Remove this browser. Idempotent.

- 200 `{ "status": true, "removed": 1 }` (or `0` when the fid was not stored).
- 400 same rule for `:fid`.
- 401 / 403 / 500 as above.

## Client use
- `onRegistered(messaging, fid => POST /api/push/devices)`. The SDK calls it after `register()`, when the FID changes and after a `pushsubscriptionchange`.
- "Disable notifications" and admin logout call `unregister(messaging)` and then `DELETE /api/push/devices/:fid`, before `/admin/logout` (the cookie is needed).
