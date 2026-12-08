"use strict";

// Web push for inbound WhatsApp messages (spec 022). Called by POST /webhooks/whatsapp after the
// reply is saved. Sends a data-only Firebase Cloud Messaging push to every registered admin device
// (table admin_push_devices). Button taps are never pushed. Every failure is swallowed and logged:
// push must never affect the webhook, the saved row or the auto-response.

const fs = require("fs");
const path = require("path");
const { listFids, removeFids, recordError } = require("./pushDevices");

// The Firebase Admin key sits in the repo root (git-ignored). Never log or print its contents.
const DEFAULT_KEY_PATH = path.join(__dirname, "..", "gec-services-firebase-adminsdk-fbsvc-805a0bdcc5.json");
const FIREBASE_APP_NAME = "gec-push";

const MAX_BODY = 120;
const LINK_BASE = "/admin?tab=whatsapp-broadcast&view=response-logs";
const WEBPUSH_OPTIONS = { headers: { Urgency: "high", TTL: "3600" } };

// Twilio MessageType values that carry content without text, and what the notification says.
const MEDIA_LABELS = {
  image: "Photo",
  audio: "Voice message",
  document: "Document",
  contacts: "Contact",
  location: "Location",
  video: "Video",
  sticker: "Sticker",
};

// FCM error codes that mean "this FID will never work again": the device row is deleted.
// Any other failure keeps the row and is only recorded in last_error.
// Verified 2026-12-08 with a dry-run send to unknown FIDs: code "messaging/installation-id-not-registered"
// (message "NotRegistered"). The token-era codes do not apply to the FID API.
const DEAD_FID_CODES = new Set(["messaging/installation-id-not-registered"]);

const digits = (value) => String(value ?? "").replace(/\D/g, "");
const oneLine = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

function waIdOf(payload) {
  return digits(payload?.WaId || payload?.From);
}

function mediaLabel(payload) {
  const label = MEDIA_LABELS[String(payload?.MessageType ?? "").toLowerCase()];
  if (label) return label;
  return Number(payload?.NumMedia) > 0 ? "Attachment" : "";
}

// Button taps (ATTEND, NOT_ATTEND, UNSUBSCRIBE, ...) are not worth an alert: skip them all.
function isButtonTap(payload) {
  return (
    String(payload?.MessageType ?? "").toLowerCase() === "button" ||
    String(payload?.ButtonPayload ?? "").trim() !== ""
  );
}

function shouldNotify(payload) {
  if (!payload || typeof payload !== "object") return false;
  if (!waIdOf(payload)) return false;
  if (isButtonTap(payload)) return false;
  return Boolean(oneLine(payload.Body) || mediaLabel(payload));
}

function cut(text) {
  return text.length > MAX_BODY ? text.slice(0, MAX_BODY - 1) + "…" : text;
}

// Data payload of the push; every value is a string (FCM requirement).
function buildPushMessage(payload, { contactName, responseId } = {}) {
  const waId = waIdOf(payload);
  const title = oneLine(contactName) || oneLine(payload?.ProfileName) || `+${waId}`;
  const body = cut(oneLine(payload?.Body) || mediaLabel(payload));

  const data = {
    type: "whatsapp_inbound",
    waId,
    title,
    body,
    tag: `wa-${waId}`,
    url: `${LINK_BASE}&reply=${waId}`,
  };
  if (responseId !== undefined && responseId !== null && responseId !== "") {
    data.msgId = `r:${responseId}`;
    data.url += `&msg=${data.msgId}`;
  }
  return { data };
}

// The number the contact is stored under in contact_book: Twilio's From ("whatsapp:+971...") without
// the channel prefix, the same match handleAutoResponse uses. WaId is only a fallback for a payload
// without From (the two can differ: for some countries WhatsApp's WaId is not the digits of From).
function callerPhone(payload) {
  const from = String(payload?.From ?? "").replace(/^whatsapp:/i, "").trim();
  return from || `+${waIdOf(payload)}`;
}

// Name of the contact for the notification title, or "" when contact_book has no match: the title
// then falls back to the WhatsApp ProfileName (see buildPushMessage).
function lookupContactName(db, payload) {
  try {
    const row = db
      .prepare("SELECT first_name, last_name FROM contact_book WHERE phone = ?")
      .get(callerPhone(payload));
    return row ? oneLine(`${row.first_name ?? ""} ${row.last_name ?? ""}`) : "";
  } catch (err) {
    return "";
  }
}

// Real sender, created on first use. null means push is switched off (no key file, bad key).
let defaultSender; // undefined = not tried yet
function getDefaultSender() {
  if (defaultSender !== undefined) return defaultSender;

  const keyPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH || DEFAULT_KEY_PATH;
  if (!fs.existsSync(keyPath)) {
    console.warn(`${Date.now()} - push disabled: no service account file`);
    return (defaultSender = null);
  }

  try {
    const { initializeApp, cert, getApps } = require("firebase-admin/app");
    const { getMessaging } = require("firebase-admin/messaging");
    const app =
      getApps().find((a) => a.name === FIREBASE_APP_NAME) ||
      initializeApp({ credential: cert(JSON.parse(fs.readFileSync(keyPath, "utf8"))) }, FIREBASE_APP_NAME);
    const messaging = getMessaging(app);
    /** @param {import("firebase-admin/messaging").FidMulticastMessage} message */
    defaultSender = (message) => messaging.sendEachForMulticast(message);
  } catch (err) {
    console.error(`${Date.now()} - push disabled: Firebase could not start:`, err.message);
    defaultSender = null;
  }
  return defaultSender;
}

/**
 * Push one inbound WhatsApp message to every registered admin device.
 * `db` and `send` can be injected (tests); `send: null` means "no sender configured".
 * Never throws. Returns { sent, failed, removed }.
 */
async function notifyInboundWhatsApp({ payload, responseId, db, send } = {}) {
  const result = { sent: 0, failed: 0, removed: 0 };
  try {
    if (!shouldNotify(payload)) return result;

    const handle = db || require("./dbService").getDB();
    const fids = listFids(handle);
    if (!fids.length) return result;

    const sender = send === undefined ? getDefaultSender() : send;
    if (!sender) return result;

    const contactName = lookupContactName(handle, payload);
    const { data } = buildPushMessage(payload, { contactName, responseId });
    const batch = await sender({ fids, data, webpush: WEBPUSH_OPTIONS });

    const dead = [];
    (batch?.responses || []).forEach((response, i) => {
      if (response.success) {
        result.sent += 1;
        return;
      }
      result.failed += 1;
      const code = response.error?.code;
      if (DEAD_FID_CODES.has(code)) {
        dead.push(fids[i]);
      } else {
        recordError(handle, fids[i], `${code ?? "error"}: ${response.error?.message ?? ""}`);
      }
    });
    if (dead.length) result.removed = removeFids(handle, dead);

    console.log(
      `${Date.now()} - push: sent=${result.sent} failed=${result.failed} removed=${result.removed}`
    );
  } catch (err) {
    console.error(`${Date.now()} - push error:`, err);
  }
  return result;
}

module.exports = { shouldNotify, buildPushMessage, notifyInboundWhatsApp, DEAD_FID_CODES };
