# Data Model: Web Push for Inbound WhatsApp Messages

## Table `admin_push_devices` (new, SQLite)

One row per browser installation that enabled notifications.

```sql
CREATE TABLE IF NOT EXISTS admin_push_devices (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  fid          TEXT NOT NULL UNIQUE,                 -- Firebase Installation ID of this browser
  admin_email  TEXT,                                 -- SSO sessions only; NULL for password login
  user_agent   TEXT,                                 -- for the admin to recognise the device
  created_at   DATETIME DEFAULT (datetime('now')),
  last_seen_at DATETIME DEFAULT (datetime('now')),   -- refreshed on every register call
  last_error   TEXT                                  -- last non-fatal send error, NULL when fine
);
```

- **Validation (server)**: `fid` is a string, 1 to 128 characters, `[A-Za-z0-9_-]` only; `user_agent` is cut to 255 characters.
- **Upsert**: registering a known `fid` updates `admin_email`, `user_agent`, `last_seen_at` and clears `last_error`.
- **Delete**: when the user disables notifications or logs out, and when a send reports the FID as unregistered or invalid.
- **Migration**: `sql_versions/<YYYYMMDDHHMMSS>_create_admin_push_devices.sql` (idempotent, `CREATE TABLE IF NOT EXISTS`), and the same statement added to `sql_versions/schema.sql`. Apply by hand before deploying, as for the other migrations.

## Push message (not stored)

FCM data payload; every value is a string.

| Key | Example | Notes |
|---|---|---|
| `type` | `whatsapp_inbound` | lets the worker and page ignore other kinds later |
| `waId` | `491728131665` | digits only, from the Twilio `WaId` field |
| `msgId` | `r:7059` | `r:` + `twilio_responses.id` returned by `dbService.create`; same format as the history `id` |
| `title` | `Anna Schmidt` | `contact_book` first + last name, matched on the webhook's `From` number (without `whatsapp:`); if there is no match, `ProfileName`; only if that is empty too, `+<waId>` |
| `body` | `Can I bring a guest?` | `Body` cut to 120 characters, or a media label |
| `url` | `/admin?tab=whatsapp-broadcast&view=response-logs&reply=491728131665&msg=r:7059` | path only; the worker resolves it against its own origin |
| `tag` | `wa-491728131665` | one notification per contact |

## Existing data used (unchanged)
- `twilio_responses.payload` JSON fields: `From`, `WaId`, `ProfileName`, `MessageType`, `ButtonPayload`, `Body`, `NumMedia`, `MediaContentType0`.
- `contact_book` (`phone` = `From` without the `whatsapp:` prefix, e.g. `+971555511018`, the same match `handleAutoResponse` uses) for the contact name. `+<WaId>` is used only when a payload has no `From`.
