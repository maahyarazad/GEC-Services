# Tasks: Web Push Notification for Inbound WhatsApp Messages

**Input**: Design documents in `specs/022-whatsapp-push-notifications/` (`plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/push-devices-api.md`, `contracts/push-message.md`, `quickstart.md`)

**Tests**: included for the server logic (the plan defines `npm run test:push`); the browser behaviour (service worker, permission, click, live refresh) is checked manually with `quickstart.md`.

**Branch**: the repo is on `main`; create a branch (e.g. `022-whatsapp-push-notifications`) before T002.

**Secret handling**: the Firebase Admin key `gec-services-firebase-adminsdk-fbsvc-805a0bdcc5.json` is in the repo root and is git-ignored. Never open, print, log, copy or commit it; code only passes its path to `firebase-admin`'s `cert()`.

## Format: `[ID] [P?] [Story] Description`
- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1 to US4 from `spec.md`

## Path conventions
Backend at the repo root (`routes/`, `services/`, `sql_versions/`, `tests/`); frontend in `public/` (`public/src/...`, static files in `public/public/`, which Vite copies to the site root).

---

## Phase 1: Setup

- [X] T001 Add the service-account key to `.gitignore`: `gec-services-firebase-adminsdk-fbsvc-805a0bdcc5.json` and the pattern `*-firebase-adminsdk-*.json` (done 2026-12-08; `git check-ignore -v` confirms, and the file no longer shows in `git status`)
- [X] T002 Install the server dependency: `npm install firebase-admin@^14.5.1` at the repo root, and add the script `"test:push": "node --test tests/push/*.test.js"` next to `test:email` in `package.json`
- [X] T003 [P] Install the client dependency: `cd public && npm install firebase@^13.4.0` (updates `public/package.json`)
- [X] T004 [P] Write the migration `sql_versions/<YYYYMMDDHHMMSS>_create_admin_push_devices.sql` (take the timestamp from `date +%Y%m%d%H%M%S`): header comment per `sql_versions/README.md` (what it does, feature 022, safe to run twice, no dependencies), then the `CREATE TABLE IF NOT EXISTS admin_push_devices (...)` statement exactly as in `data-model.md`. Add the same statement to `sql_versions/schema.sql` and a row for the new file in the Migrations table of `sql_versions/README.md`
- [X] T005 Apply the migration to the local dev database (`app.db`, git-ignored): run the new `.sql` file with the sqlite3 CLI or a one-line better-sqlite3 script, then confirm `admin_push_devices` exists with the columns from `data-model.md`
- [ ] T006 Get the Firebase **web** config and the VAPID **public** key from the club (Firebase console > Project settings > General > Your apps > Web app config, and Cloud Messaging > Web Push certificates); they are not in the service-account file, so do not open that file to look for them. Write them to `public/.env` as `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_VAPID_KEY`. Ask the user if any value is missing; the manual checks depend on it, the unit tests do not. **OPEN: waiting for the user's Firebase web config and VAPID public key.**

---

## Phase 2: Foundational (blocks every user story)

- [X] T007 Create `services/pushDevices.js` exporting, each taking the better-sqlite3 handle as first argument: `isValidFid(fid)` (string, 1-128 chars, `/^[A-Za-z0-9_-]+$/`), `upsertDevice(db, { fid, adminEmail, userAgent })` (insert, or update `admin_email`, `user_agent`, `last_seen_at = datetime('now')` and set `last_error = NULL`; cut `user_agent` to 255 chars), `removeDevice(db, fid)` (returns rows removed), `listFids(db)` (array of strings), `removeFids(db, fids)` (returns rows removed), `recordError(db, fid, message)` (sets `last_error`). Use `module.exports = { ... }` and `"use strict"` like `services/cardNumber.js`
- [X] T008 [P] Create `tests/push/pushDevices.test.js` (`node:test`, in-memory `better-sqlite3`; create the table by reading and executing the migration file found with a `*_create_admin_push_devices.sql` glob in `sql_versions/`, so test and migration cannot drift). Cases: `isValidFid` accepts a 22-char FID and rejects empty, non-string, 129 chars, spaces, `/`; `upsertDevice` twice with the same fid leaves one row and refreshes `last_seen_at`/`user_agent` and clears `last_error`; `removeDevice` returns 1 then 0; `listFids` returns all; `removeFids` removes several and ignores unknown ones; `recordError` sets `last_error`
- [X] T009 [P] Create `public/public/firebase-messaging-sw.js` per `contracts/push-message.md`: `importScripts` of `https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js` and `firebase-messaging-compat.js`; `firebase.initializeApp({...})` reading the five web-config values from its own URL query (`?apiKey=...&authDomain=...`, set by the page in T017), so nothing is pasted into the file; `messaging.onBackgroundMessage(({ data }) => ...)` that returns early unless `data?.type === "whatsapp_inbound"`, otherwise `self.registration.showNotification(data.title, { body: data.body, tag: data.tag, renotify: true, icon: "/web-app-manifest-192x192.png", data: { url: data.url } })`; a `notificationclick` handler that closes the notification, uses `clients.matchAll({ type: "window", includeUncontrolled: true })` to find a window whose pathname starts with `/admin`, then `focus()` it and `postMessage({ type: "gec:push-open", url })` to it (`WindowClient.navigate()` is refused for tabs the worker does not control), else `clients.openWindow(url)`; a link to another origin falls back to `/admin`. Do not touch `public/public/sw.js`. Check: `npm run dev` in `public/` serves it at `/firebase-messaging-sw.js`

**Checkpoint**: `npm run test:push` runs `pushDevices` tests green; the worker file loads without errors in DevTools.

---

## Phase 3: User Story 1 - Admin gets a push when someone replies (P1) 🎯 MVP

**Goal**: after the webhook saves a reply, every registered device is sent a push, except for button taps; failures never affect the webhook.

**Independent test**: `npm run test:push` passes with no credentials; with the key present and one fake device row, posting to the webhook with `curl` (see `quickstart.md` section 4) logs one send attempt for a text message and none for `MessageType=button`.

- [X] T010 [P] [US1] Create `tests/push/pushNotifications.test.js` (`node:test`; the in-memory DB loaded from the migration as in T008; add a minimal `contact_book (phone, first_name, last_name)` table for the name lookup; inject a fake `send` function instead of Firebase). Cases for `shouldNotify`: text → true; `MessageType: "button"` → false; empty `MessageType` with `ButtonPayload: "ATTEND"` → false; image with empty `Body` → true; no `WaId` → false; no `Body` and no media → false. For `buildPushMessage`: title is the contact's `first_name last_name`, else `ProfileName`, else `+<WaId>`; body cut to 120 chars; empty-text media labels Photo, Voice message, Document, Contact, Location; `msgId` is `r:<responseId>`; `url` equals `/admin?tab=whatsapp-broadcast&view=response-logs&reply=<WaId>&msg=r:<id>`; `tag` is `wa-<WaId>`; all `data` values are strings. For `notifyInboundWhatsApp`: one `send` call with all stored FIDs; no devices → no call; no sender configured → no throw and no call; sender throws → resolves (no throw); a failed response with a dead-FID code removes that row; any other failed response keeps the row and sets `last_error`
- [X] T011 [US1] Create `services/pushNotifications.js` exporting `shouldNotify(payload)`, `buildPushMessage(payload, { contactName, responseId })`, `notifyInboundWhatsApp({ payload, responseId, db, send })`. Get the default `db` with `require("./dbService").getDB()` (as `services/whatsAppSender.js` does). Rules are in `research.md` R5 and `contracts/push-message.md` (MessageType values seen: text, image, audio, document, contacts, button). Contact name: `SELECT first_name, last_name FROM contact_book WHERE phone = '+' || ?` with `WaId`. Default sender, created lazily once: path = `process.env.FIREBASE_SERVICE_ACCOUNT_PATH` or `path.join(__dirname, "..", "gec-services-firebase-adminsdk-fbsvc-805a0bdcc5.json")`; if the file does not exist, log one line `push disabled: no service account file` and return no sender; otherwise `initializeApp({ credential: cert(thatPath) })` (guard with `getApps().length`) and use `getMessaging().sendEachForMulticast({ fids, data, webpush: { headers: { Urgency: "high", TTL: "3600" } } })`. Never log the credential or its contents. After sending, delete FIDs whose response error code is in a `DEAD_FID_CODES` set (T013) with `removeFids`, and call `recordError` for other failures. Wrap everything in try/catch and log with `console.error(`${Date.now()} - push error:`, err)`; return `{ sent, failed, removed }`
- [X] T012 [US1] Wire the webhook in `routes/whatsapp_sender.js` (`POST /webhooks/whatsapp`, around line 905): add `const { notifyInboundWhatsApp } = require("../services/pushNotifications");` with the other requires; change `dbService.create("twilio_responses", {...})` to `const saved = dbService.create(...)`; replace the whole commented "Add the dispatch notification here ... // });" block with `notifyInboundWhatsApp({ payload: req.body, responseId: saved?.id }).catch((err) => console.error(`${Date.now()} - push dispatch failed:`, err));` (not awaited by anything that answers Twilio; the TwiML response is already sent above). Keep the existing `await handleAutoResponse(...)` line and the rest of the handler unchanged
- [X] T013 [US1] Find the real error code for an expired or unknown FID: in a throwaway script **outside the repo** (not committed), initialise `firebase-admin` with the key path and call `getMessaging().sendEachForMulticast({ fids: ["AAAAAAAAAAAAAAAAAAAAAA"], data: { type: "ping" } }, true)` (dry run); print only `responses[0].error.code` and `message`. Put the observed code(s) in the `DEAD_FID_CODES` set in `services/pushNotifications.js`, and add a test in `tests/push/pushNotifications.test.js` using that exact code. If the dry run does not distinguish "not registered" from other errors, also grep `node_modules/firebase-admin/lib/utils/error.js` for the messaging error codes and include the FID-related ones. Record the result in `research.md` R9
- [X] T014 [US1] Run `npm run test:push` and fix failures; then run the `curl` checks from `quickstart.md` section 4 against the local server (text message → one send attempt in the log; button payload → none; with the key file temporarily renamed → one "push disabled" line and the webhook still answers 200 TwiML). Rename the key file back afterwards. *(Done with scripts instead of `curl`: the real sender against a throwaway in-memory DB with a fake FID, because the full server starts an IMAP poller and cron jobs. Result: a button tap gives no send, a text gives a real FCM send answered `NotRegistered` and the FID is pruned, a missing key gives one `push disabled` line.)*

**Checkpoint**: US1 works on the server side. Seeing a notification on a device needs US2.

---

## Phase 4: User Story 2 - Admin turns notifications on or off per device (P1)

**Goal**: an admin can enable and disable push on this browser; the server stores and removes the Firebase Installation ID.

**Independent test**: signed in, click "Enable notifications" and allow: one row appears in `admin_push_devices`; click "Disable" (or log out): the row is removed. `curl -X POST /api/push/devices` without the cookie returns 401.

- [X] T015 [US2] Create `routes/push.js` (Express router, style of `routes/partner_onboarding.js`): `POST /api/push/devices` and `DELETE /api/push/devices/:fid` exactly as in `contracts/push-devices-api.md`, using `services/pushDevices.js` and `dbService.getDB()`; `adminEmail` from `req.user?.email`, `userAgent` from the `User-Agent` header; 400 `{ status: false, message: "Invalid fid" }` on `isValidFid` failure; 500 `{ status: false, message: "Server error" }` with `console.error(`${Date.now()} - ...`)`. No auth code of its own: `/api/` is already full-tier-only in `server.js`
- [X] T016 [US2] Register the router in `routes.js`: `const push = require("./routes/push.js");` with the other requires and add `push` to the `rootRouters` array (after `whatsapp`)
- [X] T017 [P] [US2] Create `public/src/services/push.js`. Initialise Firebase lazily (not at import time, so `Header.jsx` can import it cheaply) from `import.meta.env.VITE_FIREBASE_*`. Export `isPushSupported()` (uses `isSupported()` from `firebase/messaging` plus `"Notification" in window`), `getPushState()` returning `"unsupported" | "needs-home-screen" | "denied" | "on" | "off"` (`needs-home-screen` = iPhone/iPad user agent not running standalone), `enableNotifications()` (call only from a click: `Notification.requestPermission()`, stop unless `granted`; `navigator.serviceWorker.register("/firebase-messaging-sw.js?<the five config values as query parameters>", { scope: "/firebase-cloud-messaging-push-scope" })`; subscribe once to `onRegistered(messaging, fid => ...)` which saves the fid in `localStorage` key `gec-push-fid` and calls `POST ${import.meta.env.VITE_SERVERURL}/api/push/devices` with `credentials: "include"`; then `register(messaging, { vapidKey, serviceWorkerRegistration })`), and `disableNotifications()` (`unregister(messaging)`, then `DELETE /api/push/devices/<fid from localStorage>` with credentials, then remove the key; never throws)
- [X] T018 [US2] Create `public/src/components/Dashboard/WhatsApp/PushToggle.jsx` (MUI, same look as the other buttons in `WhatsApp.jsx`): shows "Enable notifications" / "Disable notifications" and a short status line for each `getPushState()` value ("Not supported on this browser", "On iPhone/iPad, add the app to the Home Screen first", "Blocked in browser settings"); the click handler calls `enableNotifications()` / `disableNotifications()` and refreshes the state; on mount, when permission is already `granted` and a fid is stored, re-subscribe `onRegistered` so a changed FID is posted again (call a small `ensureRegistrationListener()` exported from `push.js`)
- [X] T019 [US2] Mount it in `public/src/components/Dashboard/WhatsApp/WhatsApp.jsx`: in the side menu list that holds the "Logs" label and the Response Logs / Delivery Logs buttons (around lines 1490-1500), add a `<Divider component="div"/>`, a `<Typography sx={{fontSize: 12, fontWeight: 600}}>Notifications</Typography>` label and `<PushToggle />` below the Logs buttons; add the import
- [X] T020 [US2] In `public/src/components/utils/Header.jsx`, `HandleLogout`: before the `fetch(.../admin/logout)` call, add `await disableNotifications().catch(() => {});` (import from `../../services/push`), so the server row is removed while the cookie is still valid
- [ ] T021 [US2] Manual check, `quickstart.md` scenarios 1, 2 (with a real text message), 8 and 10; fix what fails. Also confirm an unauthenticated `curl -X POST <server>/api/push/devices -H 'Content-Type: application/json' -d '{"fid":"x"}'` returns 401 *(server side checked with a mini-app using the same two `/api/` gates: 401 no cookie, 403 limited tier, 400 bad fid, 200 register/refresh, delete 1 then 0; the browser part is still to do)* **OPEN: needs a browser and the T006 values; not run.**

**Checkpoint**: US1 + US2 together deliver the working MVP: enable on a device, get a notification when a contact writes.

---

## Phase 5: User Story 3 - The notification opens the right conversation (P1)

**Goal**: the link in the notification opens the admin WhatsApp view with the Instant Reply for that number.

**Independent test**: in a signed-in browser open `/admin?tab=whatsapp-broadcast&view=response-logs&reply=<a WaId that has history>&msg=r:<a received message id>`: the Response Logs panel opens with the Instant Reply for that number, and that message is scrolled into view and briefly highlighted. A bad `reply` value (letters) is ignored.

- [X] T022 [US3] In `public/src/components/Dashboard/WhatsApp/WhatsApp.jsx`, extend the mount-only effect that reads `?view=` (around line 1032, deps `[]`): read `reply` and `msg` from `location.search`; if `/^\d{6,20}$/.test(reply)`: `setOpenPanel("response-logs")`, store `msg` (when it matches `/^r:\d+$/`) in a new state `deepLinkMsgId`, call `onViewJson({ WaId: reply }, "instant_reply", "+" + reply)` (the modal title shows the number; the contact's name is not looked up, which is acceptable per `spec.md` US3), then remove `reply` and `msg` from the URL with `navigate({ pathname: location.pathname, search }, { replace: true })` keeping the other params. Pass `highlight_id={deepLinkMsgId}` to `<QuickReply>` in `renderModalContent` and clear it in the same places that clear `JSON_Value_Response_Log`. Also add `listenForPushOpen()` to `public/src/services/push.js` (a `navigator.serviceWorker` `message` listener that, for `{ type: "gec:push-open", url }` with a same-origin url, calls `window.location.assign(url)`) and call it once from `public/src/main.jsx`
- [X] T023 [P] [US3] In `public/src/components/Dashboard/WhatsApp/QuickReply/QuickReply.jsx` accept an optional `highlight_id` prop. After the first history page has loaded (`loadingHistory` becomes false), find the bubble with `document.querySelector(`[data-msg-id="${highlight_id}"]`)` (`ChatView.jsx` already renders `data-msg-id={msg.id}`), call `scrollIntoView({ block: "center" })` and add the CSS class `msg-highlight` for about 2 seconds; define the class in `QuickReply/QuickReply.css` (soft background flash). If the element is not found (older than page 1), do nothing
- [X] T024 [US3] Check by hand that `tab=whatsapp-broadcast` selects the WhatsApp Broadcast tab (`Dashboard.jsx` matches `slugify(tab.label)`), and what happens when the link is opened while signed out (after login, does the query survive?). If the login flow drops it, do not redesign auth: write the limitation under "Known limits" in `quickstart.md`
- [ ] T025 [US3] Manual check, `quickstart.md` scenario 4 (click the real notification, once with the admin tab open and once with it closed); fix what fails. In particular confirm the `gec:push-open` message reloads the open tab so the mount effect in T022 runs **OPEN: needs a browser and the T006 values; not run.**

**Checkpoint**: US1-US3 complete: notification, registration and click-through.

---

## Phase 6: User Story 4 - An open Instant Reply shows new messages (P2)

**Goal**: with an Instant Reply open for number N, a new message from N appears without closing it.

**Independent test**: open an Instant Reply, keep the tab focused, send a text from the same phone: the bubble appears within a few seconds; from another phone nothing changes.

- [X] T026 [US4] In `public/src/services/push.js` add `startForegroundListener()` (idempotent, lazy Firebase init): `onMessage(messaging, (payload) => { if (payload?.data?.type !== "whatsapp_inbound") return; window.dispatchEvent(new CustomEvent("gec:whatsapp-inbound", { detail: { waId: payload.data.waId, msgId: payload.data.msgId } })); })`. It is called by `QuickReply.jsx` when it mounts (T027), so it runs exactly when an Instant Reply is open, whether or not the Notifications control is on screen
- [X] T027 [US4] In `QuickReply.jsx` add an effect (cleanup removes the listener) for `gec:whatsapp-inbound`: when `String(event.detail.waId) === String(incoming_message.WaId)`, call `requestHistoryPage(null)` and merge `page.result` into `history` by `id` (keep already-loaded older messages, add entries not present, drop nothing, then sort by `new Date(received_at)` ascending). Do not change `cursor` or `hasMore` (they describe older pages). Ignore events for other numbers
- [X] T028 [P] [US4] In `public/src/components/Dashboard/WhatsApp/ChatView/ChatView.jsx` (the layout effect around lines 87-110 only scrolls to the bottom on first load and keeps position when older messages are prepended): when the last message id changes because a newer message was appended and the user is within about 80 px of the bottom, scroll to the bottom; otherwise leave the scroll position alone
- [ ] T029 [US4] Manual check, `quickstart.md` scenarios 5 and 6; fix what fails **OPEN: needs a browser and the T006 values; not run.**

---

## Phase 7: Polish and cross-cutting

- [ ] T030 Security check on the key file: with the server running, `curl -s -o /dev/null -w "%{http_code}" http://localhost:<PORT>/gec-services-firebase-adminsdk-fbsvc-805a0bdcc5.json` must not return 200 (Express serves only `public/` and the mounts in `server.js`, not the repo root); `git status` shows no key file; `git log --all --oneline -- gec-services-firebase-adminsdk-fbsvc-805a0bdcc5.json` is empty. **OPEN (partly done):** `server.js` mounts only `public/` and four upload folders (not the repo root), and the key is git-ignored and untracked; the live `curl` against the running or deployed server has not been run. On the production server the file is placed by hand and `FIREBASE_SERVICE_ACCOUNT_PATH` set if it is not in the repo root
- [X] T031 [P] Write `documents/WHATSAPP_PUSH_NOTIFICATIONS.md` (short): what is pushed and what is filtered, the env names (`FIREBASE_SERVICE_ACCOUNT_PATH`, `VITE_FIREBASE_*`), the migration to apply, where the key lives and that it must never be committed, how to turn a device off, the iOS Home Screen requirement
- [X] T032 Build and lint: `cd public && npm run build` and check `public/dist/firebase-messaging-sw.js` exists next to `sw.js`; `npm run lint` in `public/` shows no new errors in the files touched by T017-T028. *(Done: build to a scratch dir succeeded on Node 22, worker emitted at the site root, Firebase is in lazy chunks and not in the entry bundle; lint: new files clean, the only new findings in existing files are `react/prop-types` on props of components that declare none.)*
- [ ] T033 Run the full `quickstart.md` table (scenarios 1-10) on a real HTTPS or `localhost` setup and note the result of each at the end of that file **OPEN: needs a browser and the T006 values; not run.**
- [X] T034 Run `npm run test:push`, `npm run test:members`, `npm run test:email`, `npm run test:wallet`. Known failures that are **not** from this feature (they exist before it): wallet 5 (`isFamilyPartner` / family card tests), members 5 (`partnerList`), email 1 (family invitation wording at `tests/email/allTemplates.test.js:133`). Anything else failing is a regression to fix

---

## Dependencies and order
- Phase 1 first. T004 → T005 (table must exist locally). T006 needs the user's input.
- Phase 2 blocks all stories. T007 before T008/T011/T015; T009 needs T006 values (it can be written with placeholders and filled in later).
- **US1** needs T007 and the table (T005). **US2** needs T007, T009, T015-T016 (server) before the client tasks can be verified. **US3** needs T009 (click handler) and is otherwise independent of US1/US2. **US4** needs US2's `push.js`/`PushToggle.jsx` and T009.
- Within a story: tests (T010) before implementation (T011); T011 before T012-T013; T015 before T016; T017 before T018 before T019/T020; T022 before T023's manual check.
- US1 + US2 is the smallest set that shows a notification on a device. US3 and US4 are refinements on top.

## Parallel examples
- Setup: T003 and T004 together after T002.
- Foundational: T008 and T009 together once T007 exists (T009 does not depend on T007).
- US1: T010 (tests) can be written while T011 is started; T013 after T011.
- US2: server (T015-T016) and client (T017) in parallel.
- US3: T023 in parallel with T022 (different files). US4: T028 in parallel with T026-T027.
- Polish: T031 in parallel with T032.

## Implementation strategy
1. **MVP**: Phase 1, Phase 2, US1, US2. Stop and validate with `quickstart.md` scenarios 1-3, 8-10.
2. Add US3 (deep link), validate scenario 4.
3. Add US4 (live refresh), validate scenarios 5-6, then Phase 7.

## Follow-ups outside this feature
- **Verify the Twilio signature** on `POST /webhooks/whatsapp` (`X-Twilio-Signature`, needs `TWILIO_AUTH_TOKEN` and the exact public URL). Today anyone who knows the URL can post a fake reply, and this feature turns that into a push on every admin device (`research.md` R10).
- Show the contact's name in the Instant Reply title when opened from a notification (needs a lookup endpoint or the loaded contact list).
- Per-person routing of notifications (needs a user id in the admin token).
