"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const {
  shouldNotify,
  buildPushMessage,
  notifyInboundWhatsApp,
  DEAD_FID_CODES,
} = require("../../services/pushNotifications");
const { upsertDevice, listFids } = require("../../services/pushDevices");

// A Twilio inbound WhatsApp webhook body (only the fields the feature reads).
const textMsg = (extra = {}) => ({
  From: "whatsapp:+491728131665",
  WaId: "491728131665",
  ProfileName: "Anna P.",
  MessageType: "text",
  Body: "Can I bring a guest?",
  NumMedia: "0",
  ...extra,
});

function makeDb({ contacts = [], fids = [] } = {}) {
  const dir = path.join(__dirname, "..", "..", "sql_versions");
  const file = fs.readdirSync(dir).find((f) => f.endsWith("_create_admin_push_devices.sql"));
  const db = new Database(":memory:");
  db.exec(fs.readFileSync(path.join(dir, file), "utf8"));
  db.exec("CREATE TABLE contact_book (phone TEXT, first_name TEXT, last_name TEXT)");
  const ins = db.prepare("INSERT INTO contact_book (phone, first_name, last_name) VALUES (?, ?, ?)");
  contacts.forEach((c) => ins.run(c.phone, c.first_name, c.last_name));
  fids.forEach((fid) => upsertDevice(db, { fid }));
  return db;
}

// Fake of firebase-admin's sendEachForMulticast: records the call, answers per FID.
function fakeSender(answer) {
  const calls = [];
  const send = async (message) => {
    calls.push(message);
    return { responses: message.fids.map((fid, i) => answer(fid, i)) };
  };
  send.calls = calls;
  return send;
}
const ok = () => ({ success: true });

// ---------- shouldNotify ----------

test("shouldNotify: free text notifies", () => {
  assert.equal(shouldNotify(textMsg()), true);
});

test("shouldNotify: a button tap never notifies (MessageType button)", () => {
  assert.equal(shouldNotify(textMsg({ MessageType: "button", ButtonPayload: "ATTEND", Body: "Attend" })), false);
});

test("shouldNotify: a non-empty ButtonPayload never notifies, even without a MessageType", () => {
  assert.equal(shouldNotify(textMsg({ MessageType: undefined, ButtonPayload: "NOT_INTERESTED" })), false);
  assert.equal(shouldNotify(textMsg({ MessageType: "", ButtonPayload: "UNSUBSCRIBE" })), false);
});

test("shouldNotify: an empty ButtonPayload does not block a text", () => {
  assert.equal(shouldNotify(textMsg({ ButtonPayload: "" })), true);
});

test("shouldNotify: media without a caption notifies", () => {
  assert.equal(shouldNotify(textMsg({ MessageType: "image", Body: "", NumMedia: "1" })), true);
  assert.equal(shouldNotify(textMsg({ MessageType: "audio", Body: "", NumMedia: "1" })), true);
  assert.equal(shouldNotify(textMsg({ MessageType: "document", Body: "", NumMedia: "1" })), true);
  assert.equal(shouldNotify(textMsg({ MessageType: "contacts", Body: "", NumMedia: "0" })), true);
  assert.equal(shouldNotify(textMsg({ MessageType: "location", Body: "", NumMedia: "0" })), true);
});

test("shouldNotify: no number at all, or nothing to show, does not notify", () => {
  assert.equal(shouldNotify(textMsg({ WaId: undefined, From: undefined })), false);
  assert.equal(shouldNotify(textMsg({ Body: "", MessageType: "text", NumMedia: "0" })), false);
  assert.equal(shouldNotify(textMsg({ Body: "   ", MessageType: undefined, NumMedia: undefined })), false);
  assert.equal(shouldNotify(undefined), false);
  assert.equal(shouldNotify(null), false);
});

test("shouldNotify: the number can come from From when WaId is missing", () => {
  assert.equal(shouldNotify(textMsg({ WaId: undefined })), true);
});

// ---------- buildPushMessage ----------

test("buildPushMessage: title is the contact's name, else the profile name, else +number", () => {
  assert.equal(buildPushMessage(textMsg(), { contactName: "Anna Schmidt", responseId: 7 }).data.title, "Anna Schmidt");
  assert.equal(buildPushMessage(textMsg(), { responseId: 7 }).data.title, "Anna P.");
  assert.equal(buildPushMessage(textMsg({ ProfileName: "  " }), { responseId: 7 }).data.title, "+491728131665");
  assert.equal(buildPushMessage(textMsg({ ProfileName: undefined }), { contactName: "  " }).data.title, "+491728131665");
});

test("buildPushMessage: body is the text, cut to 120 characters", () => {
  assert.equal(buildPushMessage(textMsg(), { responseId: 7 }).data.body, "Can I bring a guest?");

  const exact = "x".repeat(120);
  assert.equal(buildPushMessage(textMsg({ Body: exact }), { responseId: 7 }).data.body, exact);

  const long = buildPushMessage(textMsg({ Body: "y".repeat(300) }), { responseId: 7 }).data.body;
  assert.equal(long.length, 120);
  assert.ok(long.endsWith("…"));
});

test("buildPushMessage: line breaks in the text become single spaces", () => {
  assert.equal(buildPushMessage(textMsg({ Body: "Hello\n\nthere\r\n you" }), { responseId: 7 }).data.body, "Hello there you");
});

test("buildPushMessage: media without text gets a label", () => {
  const label = (MessageType) =>
    buildPushMessage(textMsg({ MessageType, Body: "", NumMedia: "1" }), { responseId: 7 }).data.body;
  assert.equal(label("image"), "Photo");
  assert.equal(label("audio"), "Voice message");
  assert.equal(label("document"), "Document");
  assert.equal(label("contacts"), "Contact");
  assert.equal(label("location"), "Location");
  assert.equal(label("somethingnew"), "Attachment");
});

test("buildPushMessage: a caption wins over the media label", () => {
  assert.equal(buildPushMessage(textMsg({ MessageType: "image", Body: "Our table", NumMedia: "1" }), { responseId: 7 }).data.body, "Our table");
});

test("buildPushMessage: link, ids and tag", () => {
  const { data } = buildPushMessage(textMsg(), { contactName: "Anna", responseId: 7059 });
  assert.equal(data.type, "whatsapp_inbound");
  assert.equal(data.waId, "491728131665");
  assert.equal(data.msgId, "r:7059");
  assert.equal(data.tag, "wa-491728131665");
  assert.equal(
    data.url,
    "/admin?tab=whatsapp-broadcast&view=response-logs&reply=491728131665&msg=r:7059"
  );
});

test("buildPushMessage: without a saved row id the link has no msg and there is no msgId", () => {
  const { data } = buildPushMessage(textMsg(), {});
  assert.equal(data.url, "/admin?tab=whatsapp-broadcast&view=response-logs&reply=491728131665");
  assert.equal("msgId" in data, false);
});

test("buildPushMessage: every data value is a string", () => {
  const { data } = buildPushMessage(textMsg(), { contactName: "Anna", responseId: 7 });
  for (const [key, value] of Object.entries(data)) {
    assert.equal(typeof value, "string", `data.${key} must be a string`);
  }
});

// ---------- notifyInboundWhatsApp ----------

test("notify: one send to every stored fid, with the built message", async () => {
  const db = makeDb({
    fids: ["fid_one", "fid_two"],
    contacts: [{ phone: "+491728131665", first_name: "Anna", last_name: "Schmidt" }],
  });
  const send = fakeSender(ok);

  const result = await notifyInboundWhatsApp({ payload: textMsg(), responseId: 12, db, send });

  assert.equal(send.calls.length, 1);
  assert.deepEqual(send.calls[0].fids, ["fid_one", "fid_two"]);
  assert.equal(send.calls[0].data.title, "Anna Schmidt");
  assert.equal(send.calls[0].data.msgId, "r:12");
  assert.equal(send.calls[0].notification, undefined, "data-only message: no notification key");
  assert.equal(send.calls[0].webpush.headers.Urgency, "high");
  assert.equal(send.calls[0].webpush.headers.TTL, "3600");
  assert.deepEqual(result, { sent: 2, failed: 0, removed: 0 });
});

test("notify: a button tap sends nothing", async () => {
  const db = makeDb({ fids: ["fid_one"] });
  const send = fakeSender(ok);
  const result = await notifyInboundWhatsApp({
    payload: textMsg({ MessageType: "button", ButtonPayload: "ATTEND" }),
    responseId: 1,
    db,
    send,
  });
  assert.equal(send.calls.length, 0);
  assert.deepEqual(result, { sent: 0, failed: 0, removed: 0 });
});

test("notify: no registered device means no send", async () => {
  const db = makeDb();
  const send = fakeSender(ok);
  await notifyInboundWhatsApp({ payload: textMsg(), responseId: 1, db, send });
  assert.equal(send.calls.length, 0);
});

test("notify: no sender configured does not throw and sends nothing", async () => {
  const db = makeDb({ fids: ["fid_one"] });
  const result = await notifyInboundWhatsApp({ payload: textMsg(), responseId: 1, db, send: null });
  assert.deepEqual(result, { sent: 0, failed: 0, removed: 0 });
  assert.deepEqual(listFids(db), ["fid_one"]);
});

test("notify: a sender that throws is swallowed and the devices are kept", async () => {
  const db = makeDb({ fids: ["fid_one"] });
  const send = async () => {
    throw new Error("network down");
  };
  const result = await notifyInboundWhatsApp({ payload: textMsg(), responseId: 1, db, send });
  assert.deepEqual(result, { sent: 0, failed: 0, removed: 0 });
  assert.deepEqual(listFids(db), ["fid_one"]);
});

test("notify: a missing database row for the contact still sends (title falls back)", async () => {
  const db = makeDb({ fids: ["fid_one"] });
  const send = fakeSender(ok);
  await notifyInboundWhatsApp({ payload: textMsg(), responseId: 1, db, send });
  assert.equal(send.calls[0].data.title, "Anna P.");
});

test("notify: the contact is matched on From, not on WaId", async () => {
  // Mexican-style number: WhatsApp's WaId (52 + 10 digits) differs from the digits of From (521 + 10).
  const db = makeDb({
    fids: ["fid_one"],
    contacts: [{ phone: "+5215512345678", first_name: "Luis", last_name: "Garcia" }],
  });
  const send = fakeSender(ok);
  const payload = textMsg({ From: "whatsapp:+5215512345678", WaId: "525512345678" });

  await notifyInboundWhatsApp({ payload, responseId: 1, db, send });

  assert.equal(send.calls[0].data.title, "Luis Garcia");
});

test("notify: no contact_book match on From falls back to the ProfileName, even if +WaId would match", async () => {
  const db = makeDb({
    fids: ["fid_one"],
    contacts: [{ phone: "+525512345678", first_name: "Someone", last_name: "Else" }], // the +WaId form
  });
  const send = fakeSender(ok);
  const payload = textMsg({ From: "whatsapp:+5215512345678", WaId: "525512345678", ProfileName: "Luis G." });

  await notifyInboundWhatsApp({ payload, responseId: 1, db, send });

  assert.equal(send.calls[0].data.title, "Luis G.");
});

test("notify: a contact row without a name falls back to the ProfileName", async () => {
  const db = makeDb({
    fids: ["fid_one"],
    contacts: [{ phone: "+491728131665", first_name: "", last_name: null }],
  });
  const send = fakeSender(ok);

  await notifyInboundWhatsApp({ payload: textMsg(), responseId: 1, db, send });

  assert.equal(send.calls[0].data.title, "Anna P.");
});

test("notify: no contact match and no ProfileName ends with the number", async () => {
  const db = makeDb({ fids: ["fid_one"] });
  const send = fakeSender(ok);

  await notifyInboundWhatsApp({ payload: textMsg({ ProfileName: undefined }), responseId: 1, db, send });

  assert.equal(send.calls[0].data.title, "+491728131665");
});

test("notify: without From the contact is looked up by +WaId", async () => {
  const db = makeDb({
    fids: ["fid_one"],
    contacts: [{ phone: "+491728131665", first_name: "Anna", last_name: "Schmidt" }],
  });
  const send = fakeSender(ok);

  await notifyInboundWhatsApp({ payload: textMsg({ From: undefined }), responseId: 1, db, send });

  assert.equal(send.calls[0].data.title, "Anna Schmidt");
});

test("notify: a dead FID is removed, the others stay", async () => {
  const db = makeDb({ fids: ["fid_live", "fid_dead"] });
  const deadCode = [...DEAD_FID_CODES][0];
  const send = fakeSender((fid) =>
    fid === "fid_dead" ? { success: false, error: { code: deadCode, message: "gone" } } : { success: true }
  );

  const result = await notifyInboundWhatsApp({ payload: textMsg(), responseId: 1, db, send });

  assert.deepEqual(result, { sent: 1, failed: 1, removed: 1 });
  assert.deepEqual(listFids(db), ["fid_live"]);
});

test("notify: the code FCM really returns for an unknown FID removes the device", async () => {
  // Observed with a dry-run sendEachForMulticast to an unknown FID (research.md R9).
  assert.ok(DEAD_FID_CODES.has("messaging/installation-id-not-registered"));

  const db = makeDb({ fids: ["fid_dead"] });
  const send = fakeSender(() => ({
    success: false,
    error: { code: "messaging/installation-id-not-registered", message: "NotRegistered" },
  }));

  const result = await notifyInboundWhatsApp({ payload: textMsg(), responseId: 1, db, send });

  assert.deepEqual(result, { sent: 0, failed: 1, removed: 1 });
  assert.deepEqual(listFids(db), []);
});

test("notify: any other failure keeps the device and records last_error", async () => {
  const db = makeDb({ fids: ["fid_one"] });
  const send = fakeSender(() => ({
    success: false,
    error: { code: "messaging/internal-error", message: "try later" },
  }));

  const result = await notifyInboundWhatsApp({ payload: textMsg(), responseId: 1, db, send });

  assert.deepEqual(result, { sent: 0, failed: 1, removed: 0 });
  assert.deepEqual(listFids(db), ["fid_one"]);
  const row = db.prepare("SELECT last_error FROM admin_push_devices WHERE fid = 'fid_one'").get();
  assert.match(row.last_error, /messaging\/internal-error/);
});
