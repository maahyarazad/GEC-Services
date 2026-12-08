// Why "Enable notifications" cannot be used in this browser, as one plain sentence per reason.
// Pure module (no imports, no browser APIs) so it can be unit tested with `npm run test:push`.
// The codes come from services/push.js (getPushStatus / enableNotifications).

const TEXTS = {
    "not-configured": "Notifications are not set up on this site yet (Firebase settings missing in this build).",
    "insecure-context": "Notifications need a secure (https) page.",
    "no-service-worker": "This browser does not support web notifications. Use Chrome, Edge or Firefox, and not a private window.",
    "no-push-manager": "This browser does not support web notifications. Use Chrome, Edge or Firefox, and not a private window.",
    "no-notification": "This browser does not support web notifications. Use Chrome, Edge or Firefox, and not a private window.",
    "sdk-unsupported": "This browser does not support web notifications. Use Chrome, Edge or Firefox, and not a private window.",
    "indexeddb-blocked": "Notifications need browser storage. Leave private/incognito mode or allow cookies for this site.",
    "cookies-disabled": "Notifications need browser storage. Leave private/incognito mode or allow cookies for this site.",
    "sdk-load-failed": "The notification code could not be loaded. Reload the page (Ctrl/Cmd+Shift+R) and try again.",
    timeout: "Checking notification support took too long. Reload the page; private windows are not supported.",
    "ios-needs-home-screen": "On iPhone/iPad, add this app to the Home Screen first and open it from there.",
    "permission-denied":
        "Blocked in this browser: click the lock icon next to the address, open Site settings, set Notifications to Allow, then reload.",
    "permission-dismissed": "The permission prompt was closed without an answer. Click Enable notifications again and choose Allow.",
};

const GENERIC = "Notifications cannot be turned on in this browser.";

export const PUSH_REASONS = Object.keys(TEXTS);

export function reasonText(reason) {
    return Object.prototype.hasOwnProperty.call(TEXTS, reason) ? TEXTS[reason] : GENERIC;
}
