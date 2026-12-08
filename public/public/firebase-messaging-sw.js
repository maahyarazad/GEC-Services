/*
 * Firebase Cloud Messaging service worker: shows a notification when a contact writes a WhatsApp
 * message and opens the admin panel on that conversation when it is clicked.
 * Spec: specs/022-whatsapp-push-notifications/ (contracts/push-message.md).
 *
 * Separate from /sw.js (the PWA app-shell worker): the page registers this file with scope
 * /firebase-cloud-messaging-push-scope, so the two workers never compete for the same scope.
 *
 * The Firebase web config is NOT written in this file. The page registers it as
 *   /firebase-messaging-sw.js?apiKey=...&authDomain=...&projectId=...&messagingSenderId=...&appId=...
 * (values from the VITE_FIREBASE_* env vars; they are public identifiers, not secrets) and the
 * worker reads them from its own URL, so there is one source of truth.
 */

importScripts("https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js");

const params = new URL(self.location.href).searchParams;
const config = {
  apiKey: params.get("apiKey"),
  authDomain: params.get("authDomain"),
  projectId: params.get("projectId"),
  messagingSenderId: params.get("messagingSenderId"),
  appId: params.get("appId"),
};

if (config.apiKey && config.projectId && config.messagingSenderId && config.appId) {
  firebase.initializeApp(config);
  const messaging = firebase.messaging();

  // Data-only messages are never shown by the browser itself, so every message of ours must end
  // in showNotification. A message that is not ours is ignored.
  // This runs only while NO tab of the site is visible. While one is, Firebase hands the push to the
  // page instead, and src/services/push.js shows the same notification (built by src/services/
  // pushDisplay.js: keep the two identical).
  messaging.onBackgroundMessage((payload) => {
    const data = (payload && payload.data) || {};
    if (data.type !== "whatsapp_inbound") return;

    const options = {
      body: data.body || "",
      icon: "/web-app-manifest-192x192.png",
      data: { url: data.url || "/admin" },
    };
    // One notification per contact; renotify makes a newer message from the same contact alert again.
    if (data.tag) {
      options.tag = data.tag;
      options.renotify = true;
    }
    return self.registration.showNotification(data.title || "New WhatsApp message", options);
  });
} else {
  console.error("firebase-messaging-sw: Firebase config missing in the worker URL, push disabled");
}

// Only same-origin links are followed; anything else falls back to the admin home.
function resolveTarget(url) {
  try {
    const target = new URL(url || "/admin", self.location.origin);
    return target.origin === self.location.origin ? target.href : new URL("/admin", self.location.origin).href;
  } catch (err) {
    return new URL("/admin", self.location.origin).href;
  }
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = resolveTarget(event.notification.data && event.notification.data.url);

  event.waitUntil(
    (async () => {
      // Admin tabs are controlled by /sw.js, not by this worker, so they are only listed with
      // includeUncontrolled. WindowClient.navigate() is refused for such tabs, so the tab is
      // focused and told to load the link itself (see listenForPushOpen in src/services/push.js).
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const adminTab = windows.find((w) => {
        try {
          return new URL(w.url).pathname.startsWith("/admin");
        } catch (err) {
          return false;
        }
      });

      if (adminTab) {
        await adminTab.focus();
        adminTab.postMessage({ type: "gec:push-open", url: target });
        return;
      }
      await self.clients.openWindow(target);
    })()
  );
});
