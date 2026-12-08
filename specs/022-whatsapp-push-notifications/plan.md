# Implementation Plan: Web Push Notification for Inbound WhatsApp Messages

**Branch**: none yet (repo is on `main`; create e.g. `022-whatsapp-push-notifications` before implementing) | **Date**: 2026-12-08 | **Spec**: [spec.md](spec.md)

## Summary
After `POST /webhooks/whatsapp` saves a reply, send a Firebase Cloud Messaging web push to every registered admin device, unless the reply is a button tap. Devices register from a button in the WhatsApp admin area using the Installation-ID flow (`register()` / `onRegistered()` on the client, `fid:` on the server) and are stored in a new SQLite table. A data-only message is shown by a dedicated service worker; clicking it opens `/admin?tab=whatsapp-broadcast&view=response-logs&reply=<WaId>&msg=r:<id>`, which the admin client now turns into an open Instant Reply. An Instant Reply that is already open reloads its newest page when a push for the same number arrives in the focused tab.

## Technical Context
**Language**: Node.js (CommonJS, Express 4, better-sqlite3); React 19 + MUI + Vite 6 frontend (`public/`)
**New dependencies**: `firebase@^13.4.0` (public/), `firebase-admin@^14.5.1` (root). Both versions checked on npm on 2026-12-08: `register`, `onRegistered`, `unregister`, `onMessage` are exported by `@firebase/messaging`; `fid`, `fids` and `sendEachForMulticast(FidMulticastMessage)` exist in `firebase-admin` 14.5.1. `getToken()` / `token:` are deprecated and are not used.
**Storage**: SQLite `app.db`, one new table `admin_push_devices` (hand-applied migration in `sql_versions/`, plus `schema.sql`)
**Testing**: Node built-in runner (`npm run test:push`, new) for filtering, message building, device store and the send/prune flow with an injected fake sender; manual browser checks for the service worker, permission, click and live refresh (see quickstart)
**Target Platform**: Chrome/Edge/Firefox desktop and Android over HTTPS (or `localhost`); iOS 16.4+ only when the app is added to the Home Screen
**Project Type**: web application (Express backend + Vite SPA served from the same origin)
**Performance Goals**: push dispatched within ~2 s of the webhook saving the row; no added latency to the TwiML response (already sent before)
**Constraints**: push failure never affects the webhook, the saved row or the auto-response; no secrets in git; push disabled (one log line) when no service-account file is configured, so dev and tests run without Firebase
**Scale/Scope**: a handful of admin devices; ~3,000 non-button replies in the last 10 months (about 10 a day), so no queue or batching is needed

## Constitution Check
`.specify/memory/constitution.md` is still the unfilled template: no gates apply. Self-check: additive schema (new table, no change to existing ones); two new dependencies, each needed for the Firebase flow the request names; the new endpoints sit under `/api/`, which is already full-tier-admin only; no existing endpoint or response changes. Re-checked after Phase 1 design: unchanged.

## Project Structure
```text
specs/022-whatsapp-push-notifications/{spec,plan,research,data-model,quickstart}.md, contracts/{push-devices-api,push-message}.md

# Server
services/pushDevices.js                         # NEW: upsertDevice, removeDevice, listFids, removeFids (db passed in)
services/pushNotifications.js                   # NEW: shouldNotify, buildPushMessage, notifyInboundWhatsApp (lazy firebase-admin, injectable sender, prunes dead FIDs)
routes/push.js                                  # NEW: POST /api/push/devices, DELETE /api/push/devices/:fid
routes.js                                       # register the push router
routes/whatsapp_sender.js                       # webhook: use the id from dbService.create, call notifyInboundWhatsApp (replaces the commented block)
sql_versions/<YYYYMMDDHHMMSS>_create_admin_push_devices.sql
sql_versions/schema.sql                         # add the table
.gitignore                                      # DONE 2026-12-08: gec-services-firebase-adminsdk-fbsvc-805a0bdcc5.json and *-firebase-adminsdk-*.json (key sits in the repo root)
package.json                                    # firebase-admin; script test:push
tests/push/pushNotifications.test.js            # NEW
tests/push/pushDevices.test.js                  # NEW (in-memory SQLite, same pattern as tests/members/cardNumber.test.js)

# Client (public/)
package.json                                    # firebase
public/firebase-messaging-sw.js                 # NEW: static file, copied to the site root by Vite (same place as sw.js); reads its Firebase config from its own URL query
src/services/push.js                            # NEW: state, enable/disable, onRegistered -> POST, foreground onMessage -> window event, listenForPushOpen (Firebase SDK loaded lazily)
src/main.jsx                                    # call listenForPushOpen() at start
src/components/Dashboard/WhatsApp/ChatView/ChatView.jsx       # follow a newly appended message when the reader is at the bottom
src/components/Dashboard/WhatsApp/QuickReply/messageHighlight.css  # NEW: flash for the highlighted message (QuickReply.css is compiled from .scss)
src/components/Dashboard/WhatsApp/PushToggle.jsx   # NEW: enable/disable control and state text
src/components/Dashboard/WhatsApp/WhatsApp.jsx  # render PushToggle; read ?reply= and open the Instant Reply modal
src/components/Dashboard/WhatsApp/QuickReply/QuickReply.jsx  # reload newest page on "gec:whatsapp-inbound" for the same WaId, merge by id
src/components/utils/Header.jsx                 # logout: disable push for this device before calling /admin/logout
.env                                            # VITE_FIREBASE_* and VITE_FIREBASE_VAPID_KEY (public identifiers; see quickstart)
```
**Structure Decision**: single repo, backend plus SPA. Push logic lives in two small server services (device store, notifier) so the webhook change is one call and the logic is testable without Express or Firebase. The Firebase service worker is separate from the existing PWA `sw.js` (one service worker per scope; mixing them would couple push to the app-shell cache).

## Complexity Tracking
No constitution violations to justify.
