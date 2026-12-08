// How a "whatsapp_inbound" push is shown as a notification by the PAGE.
//
// While any tab of the site is visible, Firebase hands a push to the page (onMessage) and never calls
// the service worker's onBackgroundMessage, so the page has to show the notification itself.
// Keep this identical to the notification built in public/public/firebase-messaging-sw.js (a worker
// cannot import this file). Pure module: unit tested with `npm run test:push`.

const ICON = "/web-app-manifest-192x192.png";

export function buildNotification(data) {
    const d = data || {};
    const options = {
        body: d.body || "",
        icon: ICON,
        data: { url: d.url || "/admin" },
    };
    // One notification per contact; renotify makes a newer message from the same contact alert again.
    // (renotify without a tag is an error in the browser, so they are only set together.)
    if (d.tag) {
        options.tag = d.tag;
        options.renotify = true;
    }
    return { title: d.title || "New WhatsApp message", options };
}
