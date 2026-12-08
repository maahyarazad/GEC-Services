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
| 2b | Keep the admin panel open and visible on ANY page (no chat open), send a WhatsApp text from a phone | The notification still appears (the page shows it; Firebase never calls the worker while a tab is visible) |
| 3 | Tap a template button (e.g. Attend) from a test event | No notification; the row is still saved and auto-answered |
| 4 | Click the notification | The admin tab is focused (or opened) on Response Logs with that Instant Reply open, newest message visible |
| 5 | Keep that Instant Reply open and focused, send another text from the same phone | Chat shows the new message without closing, and no popup (you are already looking at it). With the window not focused (another app in front) the popup does appear |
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

## 6. Troubleshooting: I cannot enable notifications

| What the Notifications block says | Cause | What to do |
|---|---|---|
| "Checking notification support..." | The support check is still running; it can take a few seconds on a slow network, and browser storage (IndexedDB) can hang in private windows and some in-app browsers | Wait: after 8 seconds it turns into the "took too long" sentence by itself. Then use a normal Chrome, Edge or Firefox window |
| "Notifications are not set up on this site yet (Firebase settings missing in this build)." | The build has no `VITE_FIREBASE_*` values (local `npm run dev` without them, or a deploy without the secrets) | Local: copy `public/.env.example` to `public/.env` and fill it in, then restart. Production: add the six secrets and redeploy the client |
| "Notifications need a secure (https) page." | The page is opened over `http://` (not `localhost`) | Use the `https://` address |
| "This browser does not support web notifications. Use Chrome, Edge or Firefox, and not a private window." | No service worker, Push API, Notification API, or the Firebase check says unsupported | Use a current Chrome, Edge or Firefox in a normal window |
| "Notifications need browser storage. Leave private/incognito mode or allow cookies for this site." | IndexedDB cannot be opened or cookies are off | Leave the private window; allow cookies/site data for the site |
| "The notification code could not be loaded. Reload the page (Ctrl/Cmd+Shift+R) and try again." | The Firebase chunk could not be downloaded (network, ad blocker, an old cached page) | Hard-reload; if it repeats, check the Network tab for a failed `index.esm-*.js` |
| "Checking notification support took too long. Reload the page; private windows are not supported." | The support check did not finish in 8 seconds | Reload; use a normal window |
| "On iPhone/iPad, add this app to the Home Screen first and open it from there." | iOS only allows web push for a Home Screen app | Share > Add to Home Screen, then open it from the icon |
| "Blocked in this browser: click the lock icon next to the address, open Site settings, set Notifications to Allow, then reload." | The permission is `denied`; the page cannot ask again | Lock icon > Site settings > Notifications > Allow, then reload |
| Button "Enable notifications", the prompt is closed, snackbar "The permission prompt was closed without an answer..." | The prompt was dismissed (permission is still "ask") | Click the button again and choose Allow |
| Snackbar "Could not turn notifications on (messaging/...)" | Firebase refused: the text in brackets is Firebase's error code (for example a wrong VAPID key or a blocked service worker) | Check the Firebase values in the build; look at DevTools > Console for the full error |
| Snackbar "Could not save this device on the server." | `POST /api/push/devices` failed (not signed in as a full admin, server down, old server code) | Sign in again; check the server log |
| The server log says `push: sent=1 failed=0` but nothing pops up | Firebase delivered it, so the browser or the operating system is hiding it: macOS System Settings > Notifications > the browser (allow, style Banners or Alerts), Focus / Do Not Disturb on, or Chrome's own site setting. Before the foreground fix, a visible admin tab also received no popup at all | Allow notifications for the browser in the OS and turn Focus off, then send again. Test once with the tab in the background and once with it visible |

**Reading the diagnostics line.** Every time the WhatsApp page opens, the browser console prints one line,
`[push] diagnostics`, with what this browser offers (`configured`, `secureContext`, `serviceWorker`,
`pushManager`, `notification`, `permission`, `indexedDb`, `cookies`, `standalone`, `ios`, `sdkSupported`,
`fidStored`, `userAgent`) and the final `status` (`state` and `reason`). Open it with DevTools
(F12 or Cmd+Option+I) > Console, filter on `[push]`. It never contains the Installation ID, the VAPID key or any
Firebase setting, so it is safe to copy into a message.

For the browser matrix to check by hand after a deploy (Chrome normal and private window, Firefox, Safari on macOS, Safari on iPhone before and after "Add to Home Screen"): the block must always show either the "Enable notifications" button or one of the sentences above, never nothing; and the permission prompt must appear on the first click.

## Known limits (found while implementing)
- A signed-out admin who opens a notification link logs in first; the login keeps every query parameter, so the link still opens the right conversation afterwards (checked in `Dashboard.jsx`; not yet clicked through in a browser).
- The Instant Reply opened from a notification is titled `+<number>`, not the contact's name.
- Live refresh of an open chat needs notifications turned on in that browser.
- `firebase@13.4` sub-packages declare Node >= 24.12, so npm prints `EBADENGINE` on Node 22; the client build and `firebase-admin@14.5.1` (Node >= 22) work on Node 22.
