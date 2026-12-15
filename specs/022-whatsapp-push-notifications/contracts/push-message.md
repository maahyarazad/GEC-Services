# Contract: Push message, service worker and deep link

## Server send (in `services/pushNotifications.js`)
```js
messaging.sendEachForMulticast({
  fids,                                   // all rows of admin_push_devices
  data: { type, waId, msgId, title, body, url, tag },   // all strings, see data-model.md
  webpush: { headers: { Urgency: "high", TTL: "3600" } },
});
```
No `notification` key (data-only). Called once per inbound reply after `dbService.create`; never awaited by anything that answers Twilio, and wrapped so an exception is only logged.

`shouldNotify(payload)` returns false when `MessageType === "button"`, when `ButtonPayload` is non-empty, when there is no `WaId`, or when there is no `Body` and no media.

## Service worker (`/firebase-messaging-sw.js`)
- `importScripts` the Firebase compat app and messaging builds (13.4.0) and `initializeApp` with the web config, which the worker reads from its own URL query (`?apiKey=&authDomain=&projectId=&messagingSenderId=&appId=`, set by the page at registration). Without the values the worker logs an error and shows nothing.
- `messaging.onBackgroundMessage(({ data }) => self.registration.showNotification(data.title, { body: data.body, tag: data.tag, renotify: true, icon: "/web-app-manifest-192x192.png", data: { url: data.url } }))`.
- `notificationclick`: close the notification; resolve `data.url` against the worker's origin (a link to another origin falls back to `/admin`); find a window with `clients.matchAll({ type: "window", includeUncontrolled: true })` whose path starts with `/admin`; if found, `focus()` it and `postMessage({ type: "gec:push-open", url })` (`WindowClient.navigate()` is refused for tabs controlled by `/sw.js`, not by this worker); otherwise `clients.openWindow(url)`.

## Page (`src/services/push.js`)
- `isSupported()` false: the control shows "Not supported on this browser" (iPhone/iPad: "Add the app to the Home Screen first").
- `enableNotifications()`: from a click, `Notification.requestPermission()`; if `granted`, register the worker with scope `/firebase-cloud-messaging-push-scope`, then `register(messaging, { vapidKey, serviceWorkerRegistration })`.
- `onMessage(messaging, ...)` (a tab of the site is visible, so the worker is bypassed), started by `startForegroundListener()` at app start from `main.jsx` and again after `enableNotifications()` succeeds (idempotent; only when this browser has push on and the permission is granted). For a `whatsapp_inbound` message it dispatches a **cancelable** `window` event `gec:whatsapp-inbound` with `detail: { waId, msgId }`; an open Instant Reply for that `waId` reloads and, when `document.hasFocus()`, calls `preventDefault()` (the chat in front already shows it). If nobody prevented it, the page shows the notification through the push registration (scope `/firebase-cloud-messaging-push-scope`) with the same title, body, `tag`, `renotify` and `data.url` as the worker. Nothing is shown when the FID was removed (notifications off or logout) or the permission is not `granted`.
- `listenForPushOpen()` (called once from `main.jsx`, loads no Firebase code): on a `{ type: "gec:push-open", url }` message from the worker, loads `url` if it is same-origin.

## Deep link
`/admin?tab=whatsapp-broadcast&view=response-logs&reply=<WaId>&msg=r:<twilio_responses.id>`
- `reply`: digits; `WhatsApp.jsx` opens the Instant Reply for that number. Non-digit values are ignored.
- `msg`: optional; same format as the history message `id` (`r:<id>`); used to highlight the message.
- Existing `tab` and `view` behaviour is unchanged.

## Browser event
`gec:whatsapp-inbound` on `window`, `detail: { waId: string, msgId: string }`. `QuickReply` reloads history page 1 and merges by `id` when `detail.waId === incoming_message.WaId`.
