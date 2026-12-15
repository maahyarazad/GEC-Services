# Research: Web Push for Inbound WhatsApp Messages

Facts below were read from the code or checked against the installed SDK typings on 2026-12-08.

## R1 - Push API: Installation-ID flow
**Decision**: client `register()` + `onRegistered()` (FID), server `fid:` / `fids:`.
**Rationale**: `getToken()` and `token:` are marked deprecated in `firebase@13.4.0` and `firebase-admin@14.5.1`. Both packages already export the FID API (`register`, `onRegistered`, `unregister`, `onMessage`, `isSupported`; `FidMulticastMessage` with `fids`, and `sendEachForMulticast(message: FidMulticastMessage)`).
**Alternatives**: `getToken` (works today, will be removed); the `web-push` library with our own VAPID keys (no Google dependency, but the request names Firebase and the guide uses it). Do not mix FID and token calls.

## R2 - Service worker: separate file, own scope
**Finding**: the app already registers `/sw.js` at scope `/` in `public/src/main.jsx` (PWA shell, network-first navigation). Only one service worker can control a scope. Vite copies `public/public/*` to the site root (`sw.js` and `site.webmanifest` live there), and Express serves that build from the repo's `public/` folder at `/`.
**Decision**: add `public/public/firebase-messaging-sw.js`, reachable at exactly `/firebase-messaging-sw.js`. The client registers it itself with scope `/firebase-cloud-messaging-push-scope` (FCM's default scope) and hands the registration to `register(messaging, { vapidKey, serviceWorkerRegistration })` (`RegisterOptions` has both fields). Push events reach a registration whatever its scope, so `/sw.js` is untouched.
**Alternative**: `importScripts` the Firebase code into `sw.js` and reuse its registration. Rejected: any push change would re-trigger the PWA worker's install/cache lifecycle.
**Gotcha**: pages are controlled by `/sw.js`, so the click handler must call `clients.matchAll({ type: "window", includeUncontrolled: true })` to find the admin tab. For the same reason `WindowClient.navigate()` cannot be used: it is refused for a page the worker does not control. **Implemented instead**: the worker `focus()`es the tab and `postMessage`s `{ type: "gec:push-open", url }`; the page (`listenForPushOpen` in `src/services/push.js`, started from `main.jsx`) loads the link with `window.location.assign`. A same-origin check is done on both sides.

## R3 - Message shape: data-only
**Decision**: send a data-only message (all values strings): `type`, `waId`, `msgId`, `title`, `body`, `url`, `tag`. The service worker's `onBackgroundMessage` always calls `showNotification` (title, body, `tag: "wa-" + waId`, `renotify: true`, `data.url`) and a `notificationclick` handler focuses an open admin tab and tells it to load `url` (see R2), or opens a new window. A data-only message is not shown by the browser on its own, so the worker must always show one (browsers penalise silent pushes).
**Rationale**: with a `notification` payload plus `fcmOptions.link` the SDK opens the link in a new tab even if an admin tab is open, and the open tab cannot be told which chat to show. Data-only gives control of click routing and per-contact collapsing.
**Foreground**: while ANY tab of the site is visible, the Firebase SDK hands the push to the page (`onMessage`) and never calls the worker's `onBackgroundMessage` (`onPush` in `@firebase/messaging`, `hasVisibleClients`). So the worker alone shows no popup to an admin who has the panel open, which is the usual case. The page therefore (1) dispatches `gec:whatsapp-inbound` as a cancelable event for the open Instant Reply (US4) and (2) unless that chat is open AND the window has focus (it calls `preventDefault()`), shows the notification itself through the push registration (`registration.showNotification`), built by the same `pushDisplay.js` rules as the worker. The listener starts at app start (`main.jsx`), not when a chat opens, and again right after notifications are enabled.
**Server options**: `webpush.headers = { Urgency: "high", TTL: "3600" }` so a reply is not delivered hours late.

## R4 - Who receives it
**Finding**: the password-login admin token is `{ role: "admin", accessLevel: "full" }` with no user id or email; only SSO tokens carry `email`.
**Decision**: one row per device (FID) in `admin_push_devices`, optional `admin_email` for SSO sessions; every registered device gets every notification. Per-person routing needs an auth change and is out of scope.

## R5 - Which messages notify (button filter)
**Finding** (local `app.db`, 7,058 rows in `twilio_responses`, 2026-01-23 to 2026-11-20): `text` 2,911; `button` about 3,970 (`NOT_ATTEND` 1,834, `ATTEND` 934, `NOT_INTERESTED` 790, `INTERESTED` 277, `UNSUBSCRIBE` 119, `CONFIRM` 16), so 56% of rows are button taps; `image` 69, `audio` 51, `contacts` 27, `document` 11, no type 7.
**Decision**: skip when `MessageType === "button"` or `ButtonPayload` is non-empty (all button taps, not only the attend ones). Notify for `text`, `image`, `audio`, `document`, `contacts`, `location`. A row with no type, no `Body` and no media is skipped. Labels for empty-text media: Photo, Voice message, Document, Contact, Location.
**Open point for the owner**: `UNSUBSCRIBE` taps are skipped too (they are buttons). Say so if you want those to alert.

## R6 - Deep link and the history `id`
**Finding**: `GET /api/whatsapp/history/:phone` (`fetchHistory` in `services/whatsAppSender.js`) returns messages with `id: "r:<twilio_responses.id>"` for received messages and `"s:<MessageSid>"` for sent ones. Only pages that carry both cursors are cached, so page 1 (`limit=20`) always includes a row that was just inserted. `dbService.create` returns `{ id, status }`, so the webhook can use the new row id. `QuickReply` only needs `incoming_message.WaId` (history URL and quick-reply POST).
**Decision**: link = `/admin?tab=whatsapp-broadcast&view=response-logs&reply=<WaId>&msg=r:<id>`. `WhatsApp.jsx` currently reads `?view=` once on mount (empty deps); it also reads `reply` there and sets the same state the grid uses (`type: "instant_reply"`, `value: { WaId }`). The title falls back to `+<WaId>` when no contact name is at hand. `msg` is used to highlight the message and to ignore a duplicate event; the newest message is already at the bottom of page 1, so a missing or older `msg` does not break anything.
**Alternative**: look up the `twilio_responses` row by id on the client (needs a new GET endpoint). Rejected: the phone number is enough.

## R7 - Keeping an open Instant Reply fresh
**Finding**: `QuickReply` loads history in an effect keyed on `incoming_message.WaId`, so new messages do not appear while it is open. The Socket.IO server only checks that a cookie named `a-usr` is present (`includes("a-usr=")`), not that it is valid.
**Decision**: `onMessage` in the focused tab dispatches `window` event `gec:whatsapp-inbound` with `{ waId, msgId }`; `QuickReply` listens, and when `waId` matches reloads page 1 and merges by `id`. No new channel, and FCM only reaches registered admin devices.
**Alternatives**: emit on Socket.IO (phone numbers would go to unauthenticated sockets unless a verified admin room is added first); polling (extra load for little value). Limit: admins without push enabled keep today's behaviour.

## R8 - Configuration and secrets
**Decision**: the Firebase web config and the VAPID public key are public identifiers, not secrets. The page reads them from Vite env (`VITE_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_MESSAGING_SENDER_ID`, `_APP_ID`, `VITE_FIREBASE_VAPID_KEY`); the service worker is a static file that cannot read Vite env, so the page registers it as `/firebase-messaging-sw.js?apiKey=...&authDomain=...&projectId=...&messagingSenderId=...&appId=...` and the worker reads the values from its own URL (decided during implementation, replacing "paste the values into the file": one source of truth, nothing to keep in step; the values are public identifiers, so a URL is fine). The server reads the service-account JSON from `FIREBASE_SERVICE_ACCOUNT_PATH` (default `./gec-services-firebase-adminsdk-fbsvc-805a0bdcc5.json` in the repo root, where the club placed it). It is already git-ignored by name and by the pattern `*-firebase-adminsdk-*.json` (added to `.gitignore` on 2026-12-08), so a rotated key is covered too. Do not read, log or print the file's contents. Never put the service-account key or the VAPID private key in `public/`.
**Missing credentials**: `pushNotifications` logs one line and skips sending, so local dev and `npm run test:push` work without Firebase.

## R9 - Dead devices
**Decision**: send with `sendEachForMulticast({ fids, data, webpush })`; for each failed response whose error says the FID is unregistered or invalid, delete that row; other errors are stored in `last_error` and the row is kept.
**Verified 2026-12-08** with a dry-run `sendEachForMulticast` (real service-account key, nothing delivered) to three unknown FIDs, including a malformed one: every one returned code `messaging/installation-id-not-registered`, message `NotRegistered`. That is the only code in `DEAD_FID_CODES`; it is pinned in `tests/push/pushNotifications.test.js`. The token-era codes do not apply to the FID API. The same run showed that the key, project and FCM API work end to end.

## R10 - Risks and what this feature does not fix
1. **The webhook is not authenticated.** `grep` finds no `validateRequest` or `X-Twilio-Signature` check in `routes/`, `services/`, `middleware/` or `server.js`. Anyone who knows the URL can post a fake inbound message, which is saved and now also pushed to every admin device. Recommended follow-up: validate the Twilio signature (needs `TWILIO_AUTH_TOKEN` and the exact public URL). Out of scope here; the push is collapsed per contact and logged.
2. **Message text on lock screens**: body cut to 120 characters (see Assumptions in the spec).
3. **iOS**: needs Home Screen install; `isSupported()` guards the control and the UI says so.
4. **Order in the webhook**: the push is sent after `handleAutoResponse` and `dbService.create` (it needs the id). The TwiML answer is already sent, so Twilio is not delayed; the push is delayed by the auto-response, normally under a couple of seconds. Moving `create` earlier would change existing behaviour and is not done.
5. **New SDK surface**: the FID API is recent; versions are pinned with `^` on the current majors, and the fallback (token API) is documented in the guide the request came from.

## R11 - `GET /api/unsubscribe-contacts` 500 on a Phone filter (US5, found 2026-12-10)
**Evidence (production log)**: `Failed to fetch unsubscribe contacts: SqliteError: ambiguous column name: phone`, thrown by `db.prepare` in `_getTotalCount` (`services/dbService.js:639`), called at `routes/contact_book.js:558`. Reproduced locally through the real router: 500 with the same message.

**Cause**: the route called `_QuerySqlConverter` without the join, so `filterField[]=phone` became a bare `phone LIKE ?`, and `unsubscribe_contacts` (`uc`) and `contact_book` (`cb`) both have `phone` (and `id`). The converter, when given a join, builds its alias from `table_name[table_name.length - 1]`, the last character of the string (`c.phone`, "no such column"), so passing the join is not a fix. Field names, sort names and operator names are also inserted into the SQL text or looked up with `operatorMap[operator]` unchecked (an operator such as `constructor` resolves to an inherited method).

**Decision**: allow-list in the route, shared converter untouched. `services/unsubscribeQuery.js` maps the 12 response field names to qualified columns, keeps only the 12 operators the converter implements, drops legacy `filter_*` / unknown keys, and validates `page` / `pageSize` (1-100, default 25). `partner_onboarding.js` uses the same converter with a join; see "Follow-ups" in `tasks.md`.

**Why the failure was silent**: the grid's fetch ignored any status but 200; it now shows a snackbar.
