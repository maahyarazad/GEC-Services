# Quickstart: validating Web Push for WhatsApp replies

Contracts: [push-devices-api](contracts/push-devices-api.md), [push-message](contracts/push-message.md). Data: [data-model](data-model.md).

## 1. Firebase setup (once, by the club)
1. Firebase console: create a project, add a **Web app**, copy the `firebaseConfig`.
2. **Project settings > Cloud Messaging > Web configuration > Web Push certificates > Generate key pair**; copy the **public** key.
3. **Project settings > Service accounts > Generate new private key**; the key is already saved in the repo root as `gec-services-firebase-adminsdk-fbsvc-805a0bdcc5.json` and is git-ignored (also any `*-firebase-adminsdk-*.json`). The server uses that file by default; set `FIREBASE_SERVICE_ACCOUNT_PATH` to use another path. On the production server place the file by hand and do not commit it.
4. `public/.env`: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_VAPID_KEY`. Rebuild the client afterwards. The service worker needs no copy of these values: the page passes them in the worker's URL.
5. Apply `sql_versions/<ts>_create_admin_push_devices.sql` to `app.db`.

## 2. Automated checks
```bash
npm run test:push      # filter rules, message text, device store, send + prune with a fake sender
npm run test:members && npm run test:email && npm run test:wallet   # unchanged behaviour
```
Expected: all `test:push` tests pass without Firebase credentials.

## 3. Manual scenarios (HTTPS site or `localhost`, Chrome)
| # | Steps | Expected |
|---|---|---|
| 1 | Admin > WhatsApp > "Enable notifications" > Allow | Browser asks only after the click; `admin_push_devices` has one row; DevTools > Application > Service Workers shows `/firebase-messaging-sw.js` and `/sw.js` |
| 2 | Put the tab in the background, send a WhatsApp text from a phone to the club number | Notification "<name>" / text within a few seconds |
| 3 | Tap a template button (e.g. Attend) from a test event | No notification; the row is still saved and auto-answered |
| 4 | Click the notification | The admin tab is focused (or opened) on Response Logs with that Instant Reply open, newest message visible |
| 5 | Keep that Instant Reply open and focused, send another text from the same phone | Chat shows the new message without closing |
| 6 | Same, but from a different phone | Open chat unchanged |
| 7 | Send an image with no caption | Notification body "Photo" |
| 8 | Disable notifications, or log out | Row removed; no more pushes |
| 9 | Remove the service-account file and restart | One log line "push disabled"; webhook still saves rows and replies |
| 10 | Delete the row's browser data (or use a bad FID) and send | The dead FID is removed after the send |

## 4. Webhook without a phone
```bash
curl -s -X POST http://localhost:<PORT>/webhooks/whatsapp \
  -d 'From=whatsapp:+<number>' -d 'WaId=<number>' -d 'ProfileName=Test' \
  -d 'MessageType=text' -d 'Body=Hello from curl'
```
Expect TwiML `200`, a new `twilio_responses` row, and a push. Add `-d 'MessageType=button' -d 'ButtonPayload=ATTEND'` to confirm nothing is pushed. This route has no signature check today (see research R10).

## 5. Check the Firebase side without the app
Firebase console > Messaging > New campaign > Notifications > **Send test message**, using the FID from the `admin_push_devices` table (put the tab in the background first).

## Known limits (found while implementing)
- A signed-out admin who opens a notification link logs in first; the login keeps every query parameter, so the link still opens the right conversation afterwards (checked in `Dashboard.jsx`; not yet clicked through in a browser).
- The Instant Reply opened from a notification is titled `+<number>`, not the contact's name.
- Live refresh of an open chat needs notifications turned on in that browser.
- `firebase@13.4` sub-packages declare Node >= 24.12, so npm prints `EBADENGINE` on Node 22; the client build and `firebase-admin@14.5.1` (Node >= 22) work on Node 22.
