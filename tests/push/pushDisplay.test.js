"use strict";

// How a "whatsapp_inbound" push is shown as a notification when the page (not the service worker)
// has to show it: an admin tab is visible, so Firebase hands the message to the page and never calls
// the worker's onBackgroundMessage. Must stay the same as public/public/firebase-messaging-sw.js.
// public/package.json is "type": "module", the root one is not: load the ES module with import().

const test = require("node:test");
const assert = require("node:assert/strict");

const load = () => import("../../public/src/services/pushDisplay.js");

const DATA = {
  type: "whatsapp_inbound",
  waId: "491728131665",
  msgId: "r:7059",
  title: "Anna Schmidt",
  body: "Can I bring a guest?",
  url: "/admin?tab=whatsapp-broadcast&view=response-logs&reply=491728131665&msg=r:7059",
  tag: "wa-491728131665",
};

test("a full message becomes title, body, link and one-per-contact tag", async () => {
  const { buildNotification } = await load();
  const { title, options } = buildNotification(DATA);
  assert.equal(title, "Anna Schmidt");
  assert.equal(options.body, "Can I bring a guest?");
  assert.equal(options.tag, "wa-491728131665");
  assert.equal(options.renotify, true, "a newer message from the same contact must alert again");
  assert.equal(options.data.url, DATA.url);
  assert.match(options.icon, /^\/.+\.png$/);
});

test("missing fields get safe defaults, never undefined", async () => {
  const { buildNotification } = await load();
  for (const empty of [undefined, null, {}]) {
    const { title, options } = buildNotification(empty);
    assert.equal(title, "New WhatsApp message");
    assert.equal(options.body, "");
    assert.equal(options.data.url, "/admin");
    assert.ok(!("tag" in options), "no tag, so no renotify either");
    assert.ok(!("renotify" in options));
  }
});

test("renotify is only set together with a tag (the browser rejects it otherwise)", async () => {
  const { buildNotification } = await load();
  assert.equal("renotify" in buildNotification({ ...DATA, tag: "" }).options, false);
  assert.equal(buildNotification({ ...DATA }).options.renotify, true);
});

test("the options contain only plain, cloneable values", async () => {
  const { buildNotification } = await load();
  const { options } = buildNotification(DATA);
  assert.deepEqual(JSON.parse(JSON.stringify(options)), options);
});
