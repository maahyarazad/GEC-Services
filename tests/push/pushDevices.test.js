"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const {
  isValidFid,
  upsertDevice,
  removeDevice,
  listFids,
  removeFids,
  recordError,
} = require("../../services/pushDevices");

const FID = "dQw4w9WgXcQ_3k2x-Abcd"; // 22 characters, URL-safe like a real Installation ID

// Build the table from the real migration, so the test and the migration cannot drift apart.
function makeDb() {
  const dir = path.join(__dirname, "..", "..", "sql_versions");
  const file = fs.readdirSync(dir).find((f) => f.endsWith("_create_admin_push_devices.sql"));
  assert.ok(file, "migration file *_create_admin_push_devices.sql not found");
  const db = new Database(":memory:");
  db.exec(fs.readFileSync(path.join(dir, file), "utf8"));
  return db;
}

const rows = (db) => db.prepare("SELECT * FROM admin_push_devices ORDER BY id").all();

test("isValidFid accepts a real-looking FID and rejects bad input", () => {
  assert.equal(isValidFid(FID), true);
  assert.equal(isValidFid("a"), true);
  assert.equal(isValidFid("x".repeat(128)), true);
  assert.equal(isValidFid(""), false);
  assert.equal(isValidFid(undefined), false);
  assert.equal(isValidFid(12345), false);
  assert.equal(isValidFid("x".repeat(129)), false);
  assert.equal(isValidFid("has space"), false);
  assert.equal(isValidFid("a/b"), false);
  assert.equal(isValidFid("a;drop"), false);
});

test("upsertDevice inserts one row", () => {
  const db = makeDb();
  upsertDevice(db, { fid: FID, adminEmail: "a@example.com", userAgent: "UA/1" });
  const all = rows(db);
  assert.equal(all.length, 1);
  assert.equal(all[0].fid, FID);
  assert.equal(all[0].admin_email, "a@example.com");
  assert.equal(all[0].user_agent, "UA/1");
  assert.equal(all[0].last_error, null);
});

test("upsertDevice on a known fid keeps one row, refreshes it and clears last_error", () => {
  const db = makeDb();
  upsertDevice(db, { fid: FID, userAgent: "UA/1" });
  db.prepare("UPDATE admin_push_devices SET last_seen_at = '2000-01-01 00:00:00', last_error = 'boom'").run();

  upsertDevice(db, { fid: FID, adminEmail: "b@example.com", userAgent: "UA/2" });

  const all = rows(db);
  assert.equal(all.length, 1);
  assert.equal(all[0].user_agent, "UA/2");
  assert.equal(all[0].admin_email, "b@example.com");
  assert.equal(all[0].last_error, null);
  assert.notEqual(all[0].last_seen_at, "2000-01-01 00:00:00");
});

test("upsertDevice cuts a long user agent to 255 characters and stores missing values as NULL", () => {
  const db = makeDb();
  upsertDevice(db, { fid: FID, userAgent: "u".repeat(400) });
  assert.equal(rows(db)[0].user_agent.length, 255);
  assert.equal(rows(db)[0].admin_email, null);
});

test("upsertDevice refuses an invalid fid", () => {
  const db = makeDb();
  assert.throws(() => upsertDevice(db, { fid: "bad fid" }), /Invalid fid/);
  assert.equal(rows(db).length, 0);
});

test("removeDevice returns 1 and then 0", () => {
  const db = makeDb();
  upsertDevice(db, { fid: FID });
  assert.equal(removeDevice(db, FID), 1);
  assert.equal(removeDevice(db, FID), 0);
  assert.equal(rows(db).length, 0);
});

test("listFids returns every stored fid in insertion order", () => {
  const db = makeDb();
  assert.deepEqual(listFids(db), []);
  upsertDevice(db, { fid: "fid_one" });
  upsertDevice(db, { fid: "fid_two" });
  assert.deepEqual(listFids(db), ["fid_one", "fid_two"]);
});

test("removeFids removes several at once and ignores unknown ones", () => {
  const db = makeDb();
  ["fid_one", "fid_two", "fid_three"].forEach((fid) => upsertDevice(db, { fid }));
  assert.equal(removeFids(db, ["fid_one", "fid_three", "not_stored"]), 2);
  assert.deepEqual(listFids(db), ["fid_two"]);
  assert.equal(removeFids(db, []), 0);
  assert.equal(removeFids(db, undefined), 0);
});

test("recordError stores the message, cut to 500 characters", () => {
  const db = makeDb();
  upsertDevice(db, { fid: FID });
  recordError(db, FID, "e".repeat(800));
  assert.equal(rows(db)[0].last_error.length, 500);
  recordError(db, "not_stored", "ignored"); // no row, no throw
});
