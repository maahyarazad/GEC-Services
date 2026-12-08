// Web push for inbound WhatsApp messages (spec 022-whatsapp-push-notifications).
//
// Firebase Installation-ID flow: register() / onRegistered() / unregister(). The Firebase SDK is
// loaded lazily with dynamic import(), so pages that never touch push (and Header.jsx, which
// imports disableNotifications) do not pay for it in the main bundle.
//
// The device is "on" when a Firebase Installation ID (FID) is stored in localStorage AND the server
// confirmed it (POST /api/push/devices). The FID is only stored after the server said OK.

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

/**
 * "unconfigured" | "unsupported" | "needs-home-screen" | "denied" | "on" | "off"
 */
export async function getPushState() {
    if (!isConfigured()) return "unconfigured";
    if (isIos() && !isStandalone()) return "needs-home-screen";
    if (!("Notification" in window) || !("serviceWorker" in navigator)) return "unsupported";
    try {
        const { isSupported } = await import("firebase/messaging");
        if (!(await isSupported())) return "unsupported";
    } catch {
        return "unsupported";
    }
    if (Notification.permission === "denied") return "denied";
    if (Notification.permission === "granted" && storedFid()) return "on";
    return "off";
}

/**
 * Turn notifications on for this browser. Call it from a click: the permission prompt must follow a
 * user action. Resolves to { ok: true } or { ok: false, reason: "unsupported" | "denied" | "server" | "error" }.
 */
export async function enableNotifications() {
    const state = await getPushState();
    if (state === "unconfigured" || state === "unsupported" || state === "needs-home-screen") {
        return { ok: false, reason: "unsupported" };
    }
    if (state === "denied") return { ok: false, reason: "denied" };

    try {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") return { ok: false, reason: "denied" };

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
        return ok ? { ok: true } : { ok: false, reason: "server" };
    } catch (err) {
        pendingRegistration = null;
        console.error("Push: could not enable notifications", err);
        return { ok: false, reason: "error" };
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

let foregroundListener = null;
/**
 * While an admin tab is focused, Firebase hands pushes to the page instead of the service worker.
 * Re-publish a WhatsApp one as the window event "gec:whatsapp-inbound" ({ waId, msgId }) so an open
 * Instant Reply can reload itself. Idempotent; does nothing unless this browser has push turned on.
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
            onMessage(messaging, (payload) => {
                const data = payload?.data;
                if (data?.type !== "whatsapp_inbound") return;
                window.dispatchEvent(
                    new CustomEvent("gec:whatsapp-inbound", { detail: { waId: data.waId, msgId: data.msgId } })
                );
            });
        })().catch((err) => {
            foregroundListener = null;
            console.error("Push: could not start the foreground listener", err);
        });
    }
    return foregroundListener;
}
