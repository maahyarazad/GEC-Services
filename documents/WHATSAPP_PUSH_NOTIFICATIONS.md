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
- **Open chat**: when an Instant Reply is open for that number in a focused tab, it adds the new message by itself.
- Push never affects the webhook: the answer to Twilio is sent first, and any push error is only logged.

## 2. Turning it on or off (per browser)

WhatsApp Broadcast > side menu > **Notifications** > "Enable notifications". The browser asks for permission
after that click. "Disable notifications", or logging out, removes the browser from the list.
Every registered browser receives every notification (the password login has no user identity to route by).

- iPhone/iPad: add the app to the Home Screen first and open it from there.
- If the browser shows "Blocked", allow notifications for the site in the browser settings.

## 3. Setup (once per environment)

1. **Firebase console**: create a project and a **Web app**; copy its `firebaseConfig`. Under
   *Project settings > Cloud Messaging > Web Push certificates* generate a key pair and copy the **public** key.
2. **Client env** (`public/.env`, public identifiers, not secrets):
   `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`,
   `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_VAPID_KEY`.
   Rebuild the client (`cd public && npm run build`). Without these values the Notifications control says
   "not set up yet". The service worker needs no copy of them: the page passes them in the worker's URL.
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

## 5. Known limits

- The webhook does not verify Twilio's signature, so anyone who knows its URL can post a fake message, and that
  now also produces a notification. Recommended follow-up: validate `X-Twilio-Signature`.
- The Instant Reply opened from a notification shows `+<number>` as its title, not the contact's name.
- Live refresh of an open chat needs notifications turned on in that browser.
- `firebase@13.4` lists Node >= 24.12 for its sub-packages (npm prints `EBADENGINE` on Node 22). The client build
  works on Node 22; the server's `firebase-admin@14.5.1` needs Node >= 22.
