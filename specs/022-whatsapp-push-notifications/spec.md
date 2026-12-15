# Feature Specification: Web Push Notification for Inbound WhatsApp Messages

**Feature Branch**: none created (repo is on `main`; create a branch before implementing)

**Created**: 2026-12-08

**Input**: In `POST /webhooks/whatsapp` (`routes/whatsapp_sender.js`), after the reply is saved to `twilio_responses`, push a web notification (Firebase Cloud Messaging, Installation-ID flow: `register()` / `onRegistered()` on the client, `fid:` on the server) to the admin team. Button taps (`ATTEND`, `NOT_ATTEND`, ...) must not notify. The notification opens the admin WhatsApp interactive-messaging view on the right conversation. In the web client, an Instant Reply that is already open does not pick up new messages (its effect only runs on mount), so the history request `GET /api/whatsapp/history/:phone` must be used, with the message id, to keep the link and the open chat correct.

## Users

Admin-panel users (full tier) who answer WhatsApp replies from members and guests in the admin panel. Today they only see a reply when they open Response Logs and refresh.

## User Stories

### US1 - Admin gets a push when someone replies (P1)
**Acceptance**
1. Given an admin device has enabled notifications, when a contact sends a free-text, image, audio, document or contact-card message, then within a few seconds the device shows a notification titled with the contact's name from `contact_book` (matched on the webhook's `From` number), else the WhatsApp profile name (`ProfileName`), and only when both are missing `+<number>` and a body with the message text, cut to 120 characters. Media without text shows a label ("Photo", "Voice message", "Document", "Contact").
2. Given the message is a button tap (`MessageType = button` or a non-empty `ButtonPayload`), then no notification is sent. The reply is still saved and auto-answered as today.
3. Given several messages from the same contact, then they collapse into one notification per contact (the newest text wins).
4. Given the push provider is down, misconfigured or no device is registered, then the webhook behaves exactly as today: the TwiML answer is already sent, the row is saved, and the failure is only logged.

### US2 - Admin turns notifications on or off per device (P1)
**Acceptance**
1. The WhatsApp admin area has an "Enable notifications" control. It asks for browser permission only from that click, then registers the device and stores its Installation ID (FID) on the server.
2. When the FID changes (the SDK calls `onRegistered` again) the server gets the new FID; stale FIDs that Firebase reports as invalid are deleted on the next send.
3. "Disable notifications" and admin logout remove the device (client `unregister()` plus server delete). Permission `denied` or an unsupported browser shows a short message, not an error.
4. Only a signed-in full-tier admin can register or remove a device. A limited-tier or anonymous request is refused (the existing `/api/` gate already enforces this).

### US3 - The notification opens the right conversation (P1)
**Acceptance**
1. Clicking the notification focuses an open admin tab (or opens one) at `/admin?tab=whatsapp-broadcast&view=response-logs&reply=<WaId>&msg=r:<twilio_responses.id>`.
2. On load, the admin client opens the Instant Reply for that number (history from `GET /api/whatsapp/history/<WaId>?limit=20`) and scrolls to the message whose history `id` equals `msg`. History ids for received messages are `r:<twilio_responses.id>`, which is the `id` returned by `dbService.create` in the webhook.
3. If the number has no contact record, the chat still opens and the title shows `+<WaId>`.

### US4 - An open Instant Reply shows new messages (P2)
**Acceptance**
1. Given Instant Reply is open for number N and a new message from N arrives, then the chat reloads the newest page and shows it without closing the modal. The trigger is the push message arriving in the focused tab (`onMessage`), not a new socket channel.
2. A message from another number does not reload the open chat.
3. Admins who did not enable notifications keep today's behavior (no live refresh).

### US5 - The Unsubscribed Contacts grid filters and sorts without a server error (P1, fix found on this branch)
Not part of push notifications; fixed on this branch at the user's request (2026-12-10). It concerns `GET /api/unsubscribe-contacts` from feature `006-unsubscribe-contacts-list`, whose FR-004 requires server-side pagination, sorting and filtering.

**Acceptance**
1. Given the Unsubscribed Contacts panel is open, when an admin filters **Phone** "contains" `971515` (request `GET /api/unsubscribe-contacts?page=1&pageSize=25&sortField=created_at&sortOrder=desc&filterField[]=phone&filterOperator[]=contains&filterValue[]=971515`), then the server answers 200 with the matching rows and a `total` that counts the same rows, not 500.
2. Every column the grid can filter or sort on (Phone, Type, Language, Club / Partner, Unsubscribed At) works in both directions with any operator the grid offers, with the same result as the equivalent SQL on the joined tables.
3. A field name that is not a column of the grid is ignored (no filter, default sort) and never reaches the SQL text; the legacy `filter_*` query keys are ignored on this endpoint.
4. If the list cannot be loaded, the panel shows an error message instead of silently keeping the old rows.
5. Unchanged: the response envelope, the join to `contact_book`, `uc.id AS id` / `cb.id AS contact_id` aliasing (FR-009), and `DELETE /api/unsubscribe-contacts`.

## Assumptions
- Every registered admin device gets every notification. The password-login admin token has no email, so per-person routing is not possible without a new auth change.
- Message text on a lock screen is acceptable to the club (the team already reads these in the panel). The text is cut to 120 characters.
- Notifications need HTTPS (production) or `localhost`. iPhone/iPad only after "Add to Home Screen" (the app already ships a manifest and a service worker).
- Firebase project, Web app, VAPID key pair and a service-account key are created by the club in the Firebase console (see quickstart).

## Out of Scope
Notifications for delivery statuses or button taps; per-user or per-contact-type routing, quiet hours, a settings page for rules; mobile-app (native) push; verifying the Twilio signature on `/webhooks/whatsapp` (noted as a risk in `research.md`); changing the auto-response logic.
