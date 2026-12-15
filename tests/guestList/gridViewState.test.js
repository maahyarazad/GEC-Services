"use strict";

// Pure helpers behind the Guest List's visible columns and page clamping (feature 023).
// public/package.json is "type": "module", the root one is not: load the ES module with import().

const test = require("node:test");
const assert = require("node:assert/strict");

const load = () => import("../../public/src/components/utils/gridViewState.js");

const ALL = ["id", "first_name", "last_name", "active_member", "qr", "_"];
const DEFAULTS = ["first_name", "last_name", "active_member", "qr", "_"];

const fakeStorage = (initial = {}) => {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
  };
};
const throwingStorage = {
  getItem() { throw new Error("denied"); },
  setItem() { throw new Error("quota"); },
};

test("resolveVisibleFields: nothing saved, no defaults -> every column", async () => {
  const { resolveVisibleFields } = await load();
  assert.deepEqual([...resolveVisibleFields({ allFields: ALL })], ALL);
});

test("resolveVisibleFields: defaults apply when nothing is saved", async () => {
  const { resolveVisibleFields } = await load();
  const set = resolveVisibleFields({ allFields: ALL, defaults: DEFAULTS, saved: null });
  assert.ok(set instanceof Set);
  assert.deepEqual([...set].sort(), [...DEFAULTS].sort());
  assert.equal(set.has("id"), false);
});

test("resolveVisibleFields: a saved choice wins over the defaults", async () => {
  const { resolveVisibleFields } = await load();
  const set = resolveVisibleFields({ allFields: ALL, defaults: DEFAULTS, saved: ["first_name", "id"] });
  assert.deepEqual([...set].sort(), ["first_name", "id"]);
});

test("resolveVisibleFields: saved names that no longer exist are dropped", async () => {
  const { resolveVisibleFields } = await load();
  const set = resolveVisibleFields({ allFields: ALL, defaults: DEFAULTS, saved: ["first_name", "gone"] });
  assert.deepEqual([...set], ["first_name"]);
});

test("resolveVisibleFields: a saved list with no existing column falls back to the defaults", async () => {
  const { resolveVisibleFields } = await load();
  const set = resolveVisibleFields({ allFields: ALL, defaults: DEFAULTS, saved: ["gone"] });
  assert.deepEqual([...set].sort(), [...DEFAULTS].sort());
});

test("resolveVisibleFields: an empty saved list falls back to the defaults", async () => {
  const { resolveVisibleFields } = await load();
  const set = resolveVisibleFields({ allFields: ALL, defaults: DEFAULTS, saved: [] });
  assert.deepEqual([...set].sort(), [...DEFAULTS].sort());
});

test("resolveVisibleFields: defaults are filtered to existing columns", async () => {
  const { resolveVisibleFields } = await load();
  const set = resolveVisibleFields({ allFields: ["first_name", "qr"], defaults: DEFAULTS });
  assert.deepEqual([...set].sort(), ["first_name", "qr"]);
});

test("resolveVisibleFields: defaults matching no column mean every column, never an empty grid", async () => {
  const { resolveVisibleFields } = await load();
  const set = resolveVisibleFields({ allFields: ["a", "b"], defaults: ["x"], saved: null });
  assert.deepEqual([...set], ["a", "b"]);
});

test("resolveVisibleFields: a saved value that is not an array is ignored", async () => {
  const { resolveVisibleFields } = await load();
  const set = resolveVisibleFields({ allFields: ALL, defaults: DEFAULTS, saved: "first_name" });
  assert.deepEqual([...set].sort(), [...DEFAULTS].sort());
});

test("loadVisibleFields: returns the stored array", async () => {
  const { loadVisibleFields } = await load();
  const storage = fakeStorage({ k: JSON.stringify(["a", "b"]) });
  assert.deepEqual(loadVisibleFields(storage, "k"), ["a", "b"]);
});

test("loadVisibleFields: null for a missing key, corrupt JSON, a non-array, a missing key name or no storage", async () => {
  const { loadVisibleFields } = await load();
  assert.equal(loadVisibleFields(fakeStorage(), "k"), null);
  assert.equal(loadVisibleFields(fakeStorage({ k: "not json" }), "k"), null);
  assert.equal(loadVisibleFields(fakeStorage({ k: '{"a":1}' }), "k"), null);
  assert.equal(loadVisibleFields(fakeStorage({ k: '"a"' }), "k"), null);
  assert.equal(loadVisibleFields(fakeStorage({ k: '["a"]' }), undefined), null);
  assert.equal(loadVisibleFields(null, "k"), null);
  assert.equal(loadVisibleFields(undefined, "k"), null);
});

test("loadVisibleFields: keeps only string names", async () => {
  const { loadVisibleFields } = await load();
  const storage = fakeStorage({ k: JSON.stringify(["a", 3, null, "b"]) });
  assert.deepEqual(loadVisibleFields(storage, "k"), ["a", "b"]);
});

test("loadVisibleFields: never throws when the storage does", async () => {
  const { loadVisibleFields } = await load();
  assert.equal(loadVisibleFields(throwingStorage, "k"), null);
});

test("saveVisibleFields: writes a JSON array and accepts a Set", async () => {
  const { saveVisibleFields } = await load();
  const storage = fakeStorage();
  saveVisibleFields(storage, "k", ["a", "b"]);
  assert.equal(storage.data.k, '["a","b"]');
  saveVisibleFields(storage, "k2", new Set(["c"]));
  assert.equal(storage.data.k2, '["c"]');
});

test("saveVisibleFields: does nothing without a key or storage, and swallows a throwing setItem", async () => {
  const { saveVisibleFields } = await load();
  const storage = fakeStorage();
  saveVisibleFields(storage, undefined, ["a"]);
  assert.deepEqual(storage.data, {});
  assert.doesNotThrow(() => saveVisibleFields(null, "k", ["a"]));
  assert.doesNotThrow(() => saveVisibleFields(throwingStorage, "k", ["a"]));
});

test("save then load round-trips", async () => {
  const { saveVisibleFields, loadVisibleFields } = await load();
  const storage = fakeStorage();
  saveVisibleFields(storage, "k", ["first_name", "qr"]);
  assert.deepEqual(loadVisibleFields(storage, "k"), ["first_name", "qr"]);
});

test("clampPage: a page inside the range is unchanged", async () => {
  const { clampPage } = await load();
  assert.equal(clampPage(0, 25, 100), 0);
  assert.equal(clampPage(2, 25, 100), 2);
  assert.equal(clampPage(3, 25, 100), 3);
});

test("clampPage: a page past the end moves to the last page", async () => {
  const { clampPage } = await load();
  assert.equal(clampPage(4, 25, 100), 3);   // exact multiple: pages 0..3
  assert.equal(clampPage(9, 25, 101), 4);   // 101 rows: pages 0..4
  assert.equal(clampPage(1, 25, 10), 0);
});

test("clampPage: no rows, negative or invalid input gives page 0", async () => {
  const { clampPage } = await load();
  assert.equal(clampPage(5, 25, 0), 0);
  assert.equal(clampPage(-2, 25, 100), 0);
  assert.equal(clampPage(undefined, 25, 100), 0);
  assert.equal(clampPage(1, 0, 100), 0);
  assert.equal(clampPage(1, 25, undefined), 0);
});

// ── Desktop configuration (feature 023, US4): a storage key but no default set ──────────────────

test("desktop: nothing saved and no defaults shows every column", async () => {
  const { resolveVisibleFields } = await load();
  const set = resolveVisibleFields({ allFields: ALL, defaults: undefined, saved: null });
  assert.deepEqual([...set], ALL);
});

test("desktop: a saved subset is the only thing shown", async () => {
  const { resolveVisibleFields } = await load();
  const set = resolveVisibleFields({ allFields: ALL, defaults: undefined, saved: ["id", "first_name", "last_name"] });
  assert.deepEqual([...set].sort(), ["first_name", "id", "last_name"]);
});

test("desktop: a column added after the choice was saved stays hidden (known limit)", async () => {
  const { resolveVisibleFields } = await load();
  const saved = ["id", "first_name", "last_name", "active_member", "qr", "_"];
  const set = resolveVisibleFields({ allFields: [...ALL, "history"], defaults: undefined, saved });
  assert.equal(set.has("history"), false);
  assert.equal(set.size, saved.length);
});

test("desktop: a saved list holding only removed columns shows every column", async () => {
  const { resolveVisibleFields } = await load();
  const set = resolveVisibleFields({ allFields: ALL, defaults: undefined, saved: ["gone", "also_gone"] });
  assert.deepEqual([...set], ALL);
});

test("phone and desktop keys keep separate choices", async () => {
  const { saveVisibleFields, loadVisibleFields } = await load();
  const storage = fakeStorage();
  saveVisibleFields(storage, "gec.guestList.visibleColumns.mobile.v1", ["first_name"]);
  saveVisibleFields(storage, "gec.guestList.visibleColumns.desktop.v1", ["id", "qr"]);
  assert.deepEqual(loadVisibleFields(storage, "gec.guestList.visibleColumns.mobile.v1"), ["first_name"]);
  assert.deepEqual(loadVisibleFields(storage, "gec.guestList.visibleColumns.desktop.v1"), ["id", "qr"]);
});
