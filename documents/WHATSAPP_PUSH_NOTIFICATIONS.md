# Web Push Notifications for Inbound WhatsApp Messages

Source files: `routes/whatsapp_sender.js` (`POST /webhooks/whatsapp`), `services/pushNotifications.js`,
`services/pushDevices.js`, `routes/push.js`, `public/public/firebase-messaging-sw.js`,
`public/src/services/push.js`, `public/src/components/Dashboard/WhatsApp/PushToggle.jsx`,
`public/src/components/Dashboard/WhatsApp/QuickReply/QuickReply.jsx`.
Spec and design: `specs/022-whatsapp-push-notifications/`.

---

## 1. What it does

When a contact writes to the club's WhatsApp number, every admin browser that turned notifications on gets a
push notification (Firebase Cloud Messaging, Installation-ID flow). Clicking it opens the admin panel on that
conversation.

```mermaid
flowchart LR
    T["Twilio"] -- "POST /webhooks/whatsapp" --> W["webhook<br/>save row in twilio_responses"]
    W --> N["notifyInboundWhatsApp<br/>filter + build message"]
    N -- "sendEachForMulticast(fids)" --> F["Firebase Cloud Messaging"]
    F --> B["Admin browser<br/>firebase-messaging-sw.js"]
    B -- "click" --> U["/admin?tab=whatsapp-broadcast<br/>&view=response-logs&reply=WaId&msg=r:id"]
```

- **Pushed**: free text, images, voice messages, documents, contact cards, locations.
- **Not pushed**: every button tap (`MessageType = button` or a `ButtonPayload`): Attend, Not attend, Interested,
  Not interested, Unsubscribe, Confirm. They are still saved and auto-answered as before.
- **One notification per contact**: a newer message from the same contact replaces the earlier one (and alerts again).
- **Title and text**: the contact's name from `contact_book`, matched on the sender's `From` number (as the auto-response does); if there is no match, the WhatsApp profile name; only if that is empty too, `+<number>`. The message text is cut
  to 120 characters, or "Photo", "Voice message", "Document", "Contact", "Location" for media without text.
- **Panel open**: while a tab of the site is visible, Firebase gives the push to the page instead of the service worker, so the page shows the notification itself (the worker only runs when no tab is visible). If the Instant Reply for that number is open in the focused window, the new message is added to the chat by itself and no popup is shown, as you are already looking at it.
- Push never affects the webhook: the answer to Twilio is sent first, and any push error is only logged.

## 2. Turning it on or off (per browser)

WhatsApp Broadcast > side menu > **Notifications** > "Enable notifications". The browser asks for permission
after that click. "Disable notifications", or logging out, removes the browser from the list.
Every registered browser receives every notification (the password login has no user identity to route by).

- iPhone/iPad: add the app to the Home Screen first and open it from there.
- If the control cannot be used, it says why in words (see "Troubleshooting" in section 4). Private/incognito windows are not supported.

## 3. Setup (once per environment)

1. **Firebase console**: create a project and a **Web app**; copy its `firebaseConfig`. Under
   *Project settings > Cloud Messaging > Web Push certificates* generate a key pair and copy the **public** key.
2. **Client env** (`public/.env`, public identifiers, not secrets):
   `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`,
   `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_VAPID_KEY`.
   For local development copy `public/.env.example` to `public/.env` and fill it in. Rebuild the client
   (`cd public && npm run build`). Without these values the Notifications control says
   "Notifications are not set up on this site yet". The service worker needs no copy of them: the page passes them in the worker's URL.
3. **Server key**: *Project settings > Service accounts > Generate new private key*. Put the JSON file on the
   server by hand (the repo root, or any path given in `FIREBASE_SERVICE_ACCOUNT_PATH`).
   **It is a secret: never commit it, never put it in `public/`.** `.gitignore` already covers
   `gec-services-firebase-adminsdk-fbsvc-805a0bdcc5.json` and any `*-firebase-adminsdk-*.json`.
   Without the file the server logs `push disabled: no service account file` once and sends nothing.
   Restart the server after adding or replacing the file.
4. **Database**: apply `sql_versions/20261208143158_create_admin_push_devices.sql` (idempotent) to `app.db`.
5. **HTTPS**: push only works on HTTPS pages (and `localhost`). `/firebase-messaging-sw.js` must be reachable at the
   site root; it ships in the Vite build next to `sw.js`.

## 4. Operations

- **Devices**: table `admin_push_devices` (`fid`, `admin_email`, `user_agent`, `last_seen_at`, `last_error`).
  A device that Firebase reports as unregistered (`messaging/installation-id-not-registered`) is deleted on the
  next send. Other send errors are kept in `last_error` and the device stays.
- **Log lines**: `push: sent=1 failed=0 removed=0` after each notification that was sent; `push disabled: ...`
  when the key is missing or invalid; `push error: ...` for unexpected failures.
- **Rotating the key**: generate a new key in Firebase, replace the file, restart the server, delete the old key
  in the console.
- **Tests**: `npm run test:push` (needs no Firebase access).

### Troubleshooting: I cannot enable notifications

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

## 5. Known limits

- The webhook does not verify Twilio's signature, so anyone who knows its URL can post a fake message, and that
  now also produces a notification. Recommended follow-up: validate `X-Twilio-Signature`.
- The Instant Reply opened from a notification shows `+<number>` as its title, not the contact's name.
- Live refresh of an open chat needs notifications turned on in that browser.
- `firebase@13.4` lists Node >= 24.12 for its sub-packages (npm prints `EBADENGINE` on Node 22). The client build
  works on Node 22; the server's `firebase-admin@14.5.1` needs Node >= 22.
