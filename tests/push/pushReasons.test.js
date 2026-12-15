"use strict";

// Texts the admin sees when "Enable notifications" cannot be used (spec 022, phase 8).
// public/package.json is "type": "module", the root one is not: load the ES module with import().

const test = require("node:test");
const assert = require("node:assert/strict");

const load = () => import("../../public/src/services/pushReasons.js");

test("the reason codes are the documented set", async () => {
  const { PUSH_REASONS } = await load();
  assert.deepEqual(
    [...PUSH_REASONS].sort(),
    [
      "cookies-disabled",
      "indexeddb-blocked",
      "insecure-context",
      "ios-needs-home-screen",
      "no-notification",
      "no-push-manager",
      "no-service-worker",
      "not-configured",
      "permission-denied",
      "permission-dismissed",
      "sdk-load-failed",
      "sdk-unsupported",
      "timeout",
    ].sort()
  );
});

test("every reason code has its own plain sentence", async () => {
  const { PUSH_REASONS, reasonText } = await load();
  const unknown = reasonText("something-else");
  for (const code of PUSH_REASONS) {
    const text = reasonText(code);
    assert.equal(typeof text, "string", code);
    assert.ok(text.trim().length > 20, `${code}: sentence too short`);
    assert.match(text, /[.]$/, `${code}: should end with a full stop`);
    assert.notEqual(text, unknown, `${code}: must not fall back to the generic sentence`);
  }
});

test("an unknown code, null and undefined give the generic sentence", async () => {
  const { reasonText } = await load();
  const generic = reasonText("something-else");
  assert.ok(generic.trim().length > 0);
  assert.equal(reasonText(undefined), generic);
  assert.equal(reasonText(null), generic);
  assert.equal(reasonText(""), generic);
});

test("no sentence leaks the words undefined or null", async () => {
  const { PUSH_REASONS, reasonText } = await load();
  for (const code of [...PUSH_REASONS, "nope", undefined, null]) {
    assert.doesNotMatch(reasonText(code), /\b(undefined|null)\b/i, String(code));
  }
});

test("permission-denied tells where to unblock the site", async () => {
  const { reasonText } = await load();
  assert.match(reasonText("permission-denied"), /Site settings/);
});

test("a closed permission prompt is not reported as blocked", async () => {
  const { reasonText } = await load();
  assert.doesNotMatch(reasonText("permission-dismissed"), /Site settings|blocked/i);
  assert.match(reasonText("permission-dismissed"), /Allow/);
});

test("timeout mentions private windows", async () => {
  const { reasonText } = await load();
  assert.match(reasonText("timeout"), /private/i);
});

test("the sentences are not mixed up: storage, https, iPhone, setup", async () => {
  const { reasonText } = await load();
  assert.match(reasonText("insecure-context"), /https/i);
  assert.match(reasonText("ios-needs-home-screen"), /Home Screen/);
  assert.match(reasonText("indexeddb-blocked"), /private|incognito/i);
  assert.match(reasonText("cookies-disabled"), /cookies/i);
  assert.match(reasonText("not-configured"), /not set up/i);
  assert.match(reasonText("sdk-load-failed"), /reload/i);
});
