// Web push for inbound WhatsApp messages (spec 022-whatsapp-push-notifications).
//
// Firebase Installation-ID flow: register() / onRegistered() / unregister(). The Firebase SDK is
// loaded lazily with dynamic import(), so pages that never touch push (and Header.jsx, which
// imports disableNotifications) do not pay for it in the main bundle.
//
// The device is "on" when a Firebase Installation ID (FID) is stored in localStorage AND the server
// confirmed it (POST /api/push/devices). The FID is only stored after the server said OK.

import { buildNotification } from "./pushDisplay";

const SERVER = import.meta.env.VITE_SERVERURL;
const VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY;
const FID_KEY = "gec-push-fid";
const WORKER_SCOPE = "/firebase-cloud-messaging-push-scope"; // FCM's default scope, apart from /sw.js
const REGISTER_TIMEOUT_MS = 15000;

// Public identifiers from the Firebase console (not secrets), see quickstart.md.
const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

function isConfigured() {
    const { apiKey, projectId, messagingSenderId, appId } = firebaseConfig;
    return Boolean(apiKey && projectId && messagingSenderId && appId && VAPID_KEY);
}

function isIos() {
    const ua = navigator.userAgent || "";
    // iPadOS 13+ reports itself as a Mac with a touch screen.
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isStandalone() {
    return Boolean(window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone);
}

const storedFid = () => {
    try {
        return localStorage.getItem(FID_KEY);
    } catch {
        return null;
    }
};
const storeFid = (fid) => {
    try {
        localStorage.setItem(FID_KEY, fid);
    } catch {
        /* private mode: the device simply shows as off after a reload */
    }
};
const clearFid = () => {
    try {
        localStorage.removeItem(FID_KEY);
    } catch {
        /* nothing to clear */
    }
};

// The service worker reads its Firebase config from its own URL (see firebase-messaging-sw.js).
function workerUrl() {
    const params = new URLSearchParams();
    Object.entries(firebaseConfig).forEach(([key, value]) => {
        if (value) params.set(key, value);
    });
    return `/firebase-messaging-sw.js?${params}`;
}

let messagingPromise = null;
function getMessagingInstance() {
    if (!messagingPromise) {
        messagingPromise = (async () => {
            const [{ initializeApp, getApps }, { getMessaging }] = await Promise.all([
                import("firebase/app"),
                import("firebase/messaging"),
            ]);
            const app = getApps()[0] || initializeApp(firebaseConfig);
            return getMessaging(app);
        })().catch((err) => {
            messagingPromise = null; // let the next call try again
            throw err;
        });
    }
    return messagingPromise;
}

async function postDevice(fid) {
    try {
        const response = await fetch(`${SERVER}/api/push/devices`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ fid }),
        });
        return response.ok;
    } catch (err) {
        console.error("Push: could not register the device on the server", err);
        return false;
    }
}

async function deleteDevice(fid) {
    try {
        await fetch(`${SERVER}/api/push/devices/${encodeURIComponent(fid)}`, {
            method: "DELETE",
            credentials: "include",
        });
    } catch (err) {
        console.error("Push: could not remove the device on the server", err);
    }
}

// Called by the SDK after register(), when the FID changes and after a pushsubscriptionchange.
let pendingRegistration = null; // resolve function of an enableNotifications() call that is waiting
async function handleRegistered(fid) {
    const ok = await postDevice(fid);
    if (ok) storeFid(fid);
    if (pendingRegistration) pendingRegistration(ok);
}

let registrationListener = null;
// Make sure FID changes reach the server, and refresh this device's row (also heals a row the
// server removed). Safe to call often; does nothing unless this browser has push turned on.
export function ensureRegistrationListener() {
    if (!isConfigured() || !storedFid()) return Promise.resolve();
    if (!registrationListener) {
        registrationListener = (async () => {
            const [{ onRegistered }, messaging] = await Promise.all([
                import("firebase/messaging"),
                getMessagingInstance(),
            ]);
            onRegistered(messaging, handleRegistered);
            await postDevice(storedFid());
        })().catch((err) => {
            registrationListener = null;
            console.error("Push: could not start the registration listener", err);
        });
    }
    return registrationListener;
}

// Longest the support check may take. It covers loading the Firebase chunk on a slow mobile network;
// what it really guards against is IndexedDB, which can hang forever in private windows and some
// embedded browsers (the control then says why instead of staying empty).
const STATUS_TIMEOUT_MS = 8000;
const IDB_PROBE_TIMEOUT_MS = 3000;
const DIAGNOSTICS_SDK_TIMEOUT_MS = 4000;

// Resolves to `onTimeout` when `promise` has not settled after `ms`.
function withTimeout(promise, ms, onTimeout) {
    let timer;
    const timeout = new Promise((resolve) => {
        timer = setTimeout(() => resolve(onTimeout), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// The first browser feature that web push needs and this browser lacks, or null. Order matters: on an
// insecure (http) page the other APIs are missing too, and https is the thing to fix.
function missingFeature() {
    if (!window.isSecureContext) return "insecure-context";
    if (!("serviceWorker" in navigator)) return "no-service-worker";
    if (!("PushManager" in window)) return "no-push-manager";
    if (!("Notification" in window)) return "no-notification";
    return null;
}

// Everything that can be decided without loading Firebase. Returns { state, reason } when push
// cannot be turned on, or null when the SDK has to be asked next.
function cannotEnable() {
    if (!isConfigured()) return { state: "unconfigured", reason: "not-configured" };
    if (isIos() && !isStandalone()) return { state: "needs-home-screen", reason: "ios-needs-home-screen" };
    const missing = missingFeature();
    if (missing) return { state: "unsupported", reason: missing };
    if (Notification.permission === "denied") return { state: "denied", reason: "permission-denied" };
    return null;
}

// Can the browser open an IndexedDB database? (Firebase keeps the Installation ID there.)
function canOpenIndexedDb() {
    return new Promise((resolve) => {
        let timer;
        const finish = (ok) => {
            clearTimeout(timer);
            resolve(ok);
        };
        try {
            const request = indexedDB.open("gec-push-probe");
            timer = setTimeout(() => finish(false), IDB_PROBE_TIMEOUT_MS);
            request.onsuccess = () => {
                try {
                    request.result.close();
                    indexedDB.deleteDatabase("gec-push-probe");
                } catch {
                    /* the probe database is empty, leaving it behind is harmless */
                }
                finish(true);
            };
            request.onerror = () => finish(false);
            request.onblocked = () => finish(false);
        } catch {
            finish(false);
        }
    });
}

// "supported" | "unsupported" | "load-failed" (the Firebase chunk could not be fetched).
async function sdkSupport() {
    let isSupported;
    try {
        ({ isSupported } = await import("firebase/messaging"));
    } catch (err) {
        console.error("Push: could not load the Firebase messaging code", err);
        return "load-failed";
    }
    try {
        return (await isSupported()) ? "supported" : "unsupported";
    } catch {
        return "unsupported";
    }
}

async function checkStatus() {
    const blocked = cannotEnable();
    if (blocked) return blocked;

    const sdk = await sdkSupport();
    if (sdk === "load-failed") return { state: "unsupported", reason: "sdk-load-failed" };
    if (sdk === "unsupported") {
        if (navigator.cookieEnabled === false) return { state: "unsupported", reason: "cookies-disabled" };
        if (!(await canOpenIndexedDb())) return { state: "unsupported", reason: "indexeddb-blocked" };
        return { state: "unsupported", reason: "sdk-unsupported" };
    }
    if (Notification.permission === "granted" && storedFid()) return { state: "on", reason: null };
    return { state: "off", reason: null };
}

/**
 * Where this browser stands, with the reason when push cannot be turned on:
 * { state: "unconfigured" | "unsupported" | "needs-home-screen" | "denied" | "on" | "off", reason }
 * `reason` is null for "on" / "off", otherwise a code of PUSH_REASONS (pushReasons.js).
 * Never throws and never takes longer than STATUS_TIMEOUT_MS.
 */
export async function getPushStatus() {
    try {
        return await withTimeout(checkStatus(), STATUS_TIMEOUT_MS, { state: "unsupported", reason: "timeout" });
    } catch (err) {
        console.error("Push: the support check failed", err);
        return { state: "unsupported", reason: "sdk-unsupported" };
    }
}

/** Just the state of getPushStatus(). */
export async function getPushState() {
    return (await getPushStatus()).state;
}

/**
 * What this browser offers, for the console line "[push] diagnostics" (the first thing to read when
 * someone cannot enable notifications). Booleans and short strings only: never the Installation ID,
 * the VAPID key or any Firebase setting.
 */
export async function getPushDiagnostics() {
    const hasNotification = "Notification" in window;
    const sdk = await withTimeout(sdkSupport(), DIAGNOSTICS_SDK_TIMEOUT_MS, "timeout");
    return {
        configured: isConfigured(),
        secureContext: Boolean(window.isSecureContext),
        serviceWorker: "serviceWorker" in navigator,
        pushManager: "PushManager" in window,
        notification: hasNotification,
        permission: hasNotification ? Notification.permission : "unavailable",
        indexedDb: "indexedDB" in window,
        cookies: navigator.cookieEnabled !== false,
        standalone: isStandalone(),
        ios: isIos(),
        sdkSupported: sdk === "supported" ? true : sdk === "unsupported" ? false : sdk, // or "load-failed" | "timeout"
        fidStored: Boolean(storedFid()),
        userAgent: navigator.userAgent,
    };
}

/**
 * Turn notifications on for this browser. Call it straight from a click: Safari and Firefox only show
 * the permission prompt when it is requested from the user's action itself, so nothing is awaited
 * before Notification.requestPermission().
 * Resolves to { ok: true } or { ok: false, reason, detail? }: `reason` is a code of PUSH_REASONS, or
 * "server" (the device could not be saved) or "error" (Firebase failed; `detail` is its error code).
 */
export async function enableNotifications() {
    const blocked = cannotEnable();
    if (blocked) return { ok: false, reason: blocked.reason };

    try {
        if (Notification.permission !== "granted") {
            const permission = await Notification.requestPermission(); // first await, on purpose
            if (permission === "denied") return { ok: false, reason: "permission-denied" };
            if (permission !== "granted") return { ok: false, reason: "permission-dismissed" };
        }

        const status = await getPushStatus(); // SDK and storage support
        if (status.state === "unsupported") return { ok: false, reason: status.reason };

        const [{ register, onRegistered }, messaging, serviceWorkerRegistration] = await Promise.all([
            import("firebase/messaging"),
            getMessagingInstance(),
            navigator.serviceWorker.register(workerUrl(), { scope: WORKER_SCOPE }),
        ]);

        if (!registrationListener) {
            registrationListener = Promise.resolve(onRegistered(messaging, handleRegistered));
        }

        const confirmed = new Promise((resolve) => {
            pendingRegistration = resolve;
            setTimeout(() => resolve(false), REGISTER_TIMEOUT_MS);
        });
        await register(messaging, { vapidKey: VAPID_KEY, serviceWorkerRegistration });
        const ok = await confirmed;
        pendingRegistration = null;
        if (ok) startForegroundListener(); // the app-start call (main.jsx) found push still off
        return ok ? { ok: true } : { ok: false, reason: "server" };
    } catch (err) {
        pendingRegistration = null;
        console.error("Push: could not enable notifications", err);
        return { ok: false, reason: "error", detail: String(err?.code || err?.message || "").slice(0, 120) };
    }
}

/**
 * Turn notifications off for this browser: unregister from Firebase and remove the server row.
 * Never throws, and does nothing (and loads no Firebase code) when this browser never enabled push,
 * so it is safe to call on every logout.
 */
export async function disableNotifications() {
    const fid = storedFid();
    if (!fid) return;

    try {
        if (isConfigured()) {
            const [{ unregister }, messaging] = await Promise.all([
                import("firebase/messaging"),
                getMessagingInstance(),
            ]);
            await unregister(messaging);
        }
    } catch (err) {
        console.error("Push: could not unregister from Firebase", err);
    }
    await deleteDevice(fid);
    clearFid();
}

let pushOpenListening = false;
/**
 * A notification click is handled by firebase-messaging-sw.js: it focuses an open admin tab and
 * posts { type: "gec:push-open", url } to it (WindowClient.navigate() is refused for tabs the worker
 * does not control, and admin tabs are controlled by /sw.js). This loads that link. Called once at
 * app start (main.jsx); loads no Firebase code.
 */
export function listenForPushOpen() {
    if (pushOpenListening || !("serviceWorker" in navigator)) return;
    pushOpenListening = true;

    navigator.serviceWorker.addEventListener("message", (event) => {
        const data = event.data;
        if (data?.type !== "gec:push-open" || typeof data.url !== "string") return;
        try {
            const target = new URL(data.url, window.location.origin);
            if (target.origin !== window.location.origin) return; // same-origin links only
            window.location.assign(target.href);
        } catch {
            /* malformed link: ignore */
        }
    });
    navigator.serviceWorker.startMessages?.();
}

// The registration that owns the push subscription (scope WORKER_SCOPE), not the PWA's /sw.js.
async function pushRegistration() {
    const registrations = await navigator.serviceWorker.getRegistrations();
    return registrations.find((registration) => {
        try {
            return new URL(registration.scope).pathname === WORKER_SCOPE;
        } catch {
            return false;
        }
    });
}

// Show the push as a notification from the page. The click is handled by the same worker
// (firebase-messaging-sw.js) that owns the registration, exactly like a background notification.
async function showForegroundNotification(data) {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const registration = await pushRegistration();
    if (!registration) return;
    const { title, options } = buildNotification(data);
    await registration.showNotification(title, options);
}

let foregroundListener = null;
/**
 * While any tab of the site is visible, Firebase hands pushes to the page instead of the service
 * worker, so the page must do two things with a WhatsApp one:
 *  1. publish the window event "gec:whatsapp-inbound" ({ waId, msgId }); an open Instant Reply for
 *     that number reloads itself and calls event.preventDefault() when the reader is looking at it
 *     (the event is cancelable), which means no popup is needed;
 *  2. otherwise show the notification itself, as the worker would have.
 * Started once at app start (main.jsx). Idempotent; does nothing unless this browser has push turned on.
 */
export function startForegroundListener() {
    if (!isConfigured() || !storedFid() || !("Notification" in window) || Notification.permission !== "granted") {
        return Promise.resolve();
    }
    if (!foregroundListener) {
        foregroundListener = (async () => {
            const [{ onMessage }, messaging] = await Promise.all([
                import("firebase/messaging"),
                getMessagingInstance(),
            ]);
            onMessage(messaging, async (payload) => {
                const data = payload?.data;
                if (data?.type !== "whatsapp_inbound") return;
                if (!storedFid()) return; // notifications were turned off or the admin logged out in this tab

                const handled = !window.dispatchEvent(
                    new CustomEvent("gec:whatsapp-inbound", {
                        detail: { waId: data.waId, msgId: data.msgId },
                        cancelable: true,
                    })
                ); // true: the chat that is open and focused already shows it
                if (handled) return;

                try {
                    await showForegroundNotification(data);
                } catch (err) {
                    console.error("Push: could not show the notification", err);
                }
            });
        })().catch((err) => {
            foregroundListener = null;
            console.error("Push: could not start the foreground listener", err);
        });
    }
    return foregroundListener;
}
