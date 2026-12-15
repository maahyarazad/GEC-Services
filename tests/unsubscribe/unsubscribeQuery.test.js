"use strict";

// GET /api/unsubscribe-contacts returned 500 ("ambiguous column name: phone") when the grid
// filtered on Phone, because the shared query converter does not qualify column names for a
// join. services/unsubscribeQuery.js maps the grid's field names to qualified columns first.
//
// Deliberately does NOT require services/dbService.js: it opens app.db at import and logs
// every statement.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const {
  UNSUBSCRIBE_FIELDS,
  sanitizeUnsubscribeQuery,
} = require("../../services/unsubscribeQuery");

// Build both tables from the real schema file, so the test cannot drift from it.
function makeDb() {
  const schema = fs.readFileSync(
    path.join(__dirname, "..", "..", "sql_versions", "schema.sql"),
    "utf8"
  );
  const contact = schema.match(/CREATE TABLE IF NOT EXISTS contact_book \([\s\S]*?\n\);/);
  const unsub = schema.match(/CREATE TABLE IF NOT EXISTS unsubscribe_contacts \([\s\S]*?\n\);/);
  assert.ok(contact, "contact_book CREATE TABLE not found in schema.sql");
  assert.ok(unsub, "unsubscribe_contacts CREATE TABLE not found in schema.sql");

  const db = new Database(":memory:");
  db.exec(contact[0]);
  db.exec(unsub[0]);
  db.prepare(
    "INSERT INTO contact_book (first_name, last_name, phone, language, type, club_partner_name) VALUES (?, ?, ?, ?, ?, ?)"
  ).run("Anna", "Example", "971515000001", "en", "club_member", "Partner A");
  const ins = db.prepare("INSERT INTO unsubscribe_contacts (phone) VALUES (?)");
  ins.run(971515000001); // matches the contact above
  ins.run(971501112222); // no contact: every cb.* column is NULL
  return db;
}

const JOIN = "FROM unsubscribe_contacts AS uc LEFT JOIN contact_book AS cb ON cb.phone = uc.phone";
const COLUMNS =
  "uc.id AS id, uc.phone AS phone, uc.created_at, cb.id AS contact_id, cb.first_name";

// The query the report sent: Phone contains 971515, newest first.
const REPORTED = {
  page: "1",
  pageSize: "25",
  sortField: "created_at",
  sortOrder: "desc",
  filterField: ["phone"],
  filterOperator: ["contains"],
  filterValue: ["971515"],
};

test("the reported request: phone filter is qualified and the joined query runs", () => {
  const db = makeDb();
  const q = sanitizeUnsubscribeQuery(REPORTED);

  assert.deepEqual(q.filterField, ["uc.phone"]);
  assert.deepEqual(q.filterOperator, ["contains"]);
  assert.deepEqual(q.filterValue, ["971515"]);
  assert.equal(q.sortField, "uc.created_at");
  assert.equal(q.sortOrder, "desc");

  const rows = db
    .prepare(
      `SELECT ${COLUMNS} ${JOIN} WHERE ${q.filterField[0]} LIKE ? ORDER BY ${q.sortField} DESC`
    )
    .all("%971515%");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].phone, 971515000001);
  assert.equal(rows[0].first_name, "Anna");
});

test("documents the bug: a bare phone column is ambiguous on the joined tables", () => {
  const db = makeDb();
  assert.throws(
    () => db.prepare(`SELECT ${COLUMNS} ${JOIN} WHERE phone LIKE ?`).all("%971515%"),
    /ambiguous column name: phone/
  );
  assert.throws(
    () => db.prepare(`SELECT COUNT(*) AS count ${JOIN} WHERE phone LIKE ?`).get("%971515%"),
    /ambiguous column name: phone/
  );
});

test("every allow-listed field works as a filter and as a sort on the joined tables", () => {
  const db = makeDb();
  const entries = Object.entries(UNSUBSCRIBE_FIELDS);
  assert.equal(entries.length, 12);
  for (const [name, column] of entries) {
    assert.match(column, /^(uc|cb)\.[a-z_]+$/, `${name} must map to a qualified column`);
    assert.doesNotThrow(
      () => db.prepare(`SELECT COUNT(*) AS count ${JOIN} WHERE ${column} LIKE ?`).get("%1%"),
      `filter on ${name}`
    );
    for (const dir of ["ASC", "DESC"]) {
      assert.doesNotThrow(
        () => db.prepare(`SELECT ${COLUMNS} ${JOIN} ORDER BY ${column} ${dir}`).all(),
        `sort on ${name} ${dir}`
      );
    }
  }
});

test("the table-qualified columns keep the right owner (FR-009 aliasing)", () => {
  assert.equal(UNSUBSCRIBE_FIELDS.id, "uc.id");
  assert.equal(UNSUBSCRIBE_FIELDS.contact_id, "cb.id");
  assert.equal(UNSUBSCRIBE_FIELDS.phone, "uc.phone");
  assert.equal(UNSUBSCRIBE_FIELDS.created_at, "uc.created_at");
  assert.equal(UNSUBSCRIBE_FIELDS.type, "cb.type");
  assert.equal(UNSUBSCRIBE_FIELDS.language, "cb.language");
  assert.equal(UNSUBSCRIBE_FIELDS.club_partner_name, "cb.club_partner_name");
  assert.ok(Object.isFrozen(UNSUBSCRIBE_FIELDS));
});

test("unknown filter fields are dropped with their operator and value, order kept aligned", () => {
  const bad = [
    "bogus",
    "constructor",
    "__proto__",
    "toString",
    "hasOwnProperty",
    "uc.phone",
    "cb.id",
    "phone; DROP TABLE contact_book",
    "1=1 --",
    "",
  ];
  for (const field of bad) {
    const q = sanitizeUnsubscribeQuery({
      filterField: [field],
      filterOperator: ["contains"],
      filterValue: ["x"],
    });
    assert.deepEqual(q.filterField, [], `field ${JSON.stringify(field)} must be dropped`);
    assert.deepEqual(q.filterOperator, []);
    assert.deepEqual(q.filterValue, []);
  }

  const q = sanitizeUnsubscribeQuery({
    filterField: ["bogus", "type"],
    filterOperator: ["contains", "equals"],
    filterValue: ["a", "club_member"],
  });
  assert.deepEqual(q.filterField, ["cb.type"]);
  assert.deepEqual(q.filterOperator, ["equals"]);
  assert.deepEqual(q.filterValue, ["club_member"]);
});

test("unknown sortField and invalid sortOrder are left out; valid ones are kept", () => {
  assert.equal("sortField" in sanitizeUnsubscribeQuery({ sortField: "phone;--" }), false);
  assert.equal("sortField" in sanitizeUnsubscribeQuery({ sortField: "constructor" }), false);
  assert.equal("sortField" in sanitizeUnsubscribeQuery({ sortField: "uc.id" }), false);
  assert.equal("sortField" in sanitizeUnsubscribeQuery({ sortField: ["phone"] }), false);

  assert.equal("sortOrder" in sanitizeUnsubscribeQuery({ sortOrder: "sideways" }), false);
  assert.equal("sortOrder" in sanitizeUnsubscribeQuery({ sortOrder: "desc; DROP" }), false);
  assert.equal(sanitizeUnsubscribeQuery({ sortOrder: "DESC" }).sortOrder, "desc");
  assert.equal(sanitizeUnsubscribeQuery({ sortOrder: "Asc" }).sortOrder, "asc");
  assert.equal(sanitizeUnsubscribeQuery({ sortField: "type" }).sortField, "cb.type");
});

test("legacy and unknown keys never reach the converter", () => {
  const q = sanitizeUnsubscribeQuery({
    ...REPORTED,
    filter_phone: "1",
    filter_payload_x: "1",
    payload_a_b: "1",
    anything: "else",
  });
  assert.deepEqual(Object.keys(q).sort(), [
    "filterField",
    "filterOperator",
    "filterValue",
    "page",
    "pageSize",
    "sortField",
    "sortOrder",
  ]);
  for (const key of Object.keys(q)) {
    assert.equal(/^filter_|payload|anything/.test(key), false);
  }
});

test("non-string entries are skipped without throwing; a single value works like an array", () => {
  const q = sanitizeUnsubscribeQuery({
    // what qs builds from filterValue[0][x]=1 and filterField[a]=b
    filterField: ["phone", { a: "b" }, ["type"], "language"],
    filterOperator: ["contains", "contains", "contains", "equals"],
    filterValue: [{ x: "1" }, "v", "v", "en"],
  });
  assert.deepEqual(q.filterField, ["cb.language"]);
  assert.deepEqual(q.filterOperator, ["equals"]);
  assert.deepEqual(q.filterValue, ["en"]);

  const single = sanitizeUnsubscribeQuery({
    filterField: "phone",
    filterOperator: "contains",
    filterValue: "971515",
  });
  assert.deepEqual(single.filterField, ["uc.phone"]);
  assert.deepEqual(single.filterOperator, ["contains"]);
  assert.deepEqual(single.filterValue, ["971515"]);

  assert.doesNotThrow(() => sanitizeUnsubscribeQuery(undefined));
  assert.doesNotThrow(() => sanitizeUnsubscribeQuery(null));
  assert.doesNotThrow(() => sanitizeUnsubscribeQuery({}));
  assert.deepEqual(sanitizeUnsubscribeQuery({}).filterField, []);
});

test("only the operators the converter implements are passed on", () => {
  // The converter looks operators up with operatorMap[operator]; names such as
  // "constructor" or "toString" would resolve to inherited Object methods, not undefined.
  const good = [
    "contains", "equals", "startsWith", "endsWith", "eq", "neq",
    "gt", "gte", "lt", "lte", "isEmpty", "isNotEmpty",
  ];
  for (const op of good) {
    const q = sanitizeUnsubscribeQuery({ filterField: ["type"], filterOperator: [op], filterValue: ["x"] });
    assert.deepEqual(q.filterOperator, [op], `operator ${op} must be kept`);
  }
  for (const op of ["constructor", "__proto__", "toString", "isAnyOf", "CONTAINS", "= 1 OR 1", "", null, 5, {}, ["contains"]]) {
    const q = sanitizeUnsubscribeQuery({ filterField: ["type"], filterOperator: [op], filterValue: ["x"] });
    assert.deepEqual(q.filterField, [], `operator ${JSON.stringify(op)} must drop the entry`);
    assert.deepEqual(q.filterOperator, []);
    assert.deepEqual(q.filterValue, []);
  }
  // a field with no operator at all (arrays of different length) is dropped, later entries stay aligned
  const q = sanitizeUnsubscribeQuery({ filterField: ["type", "language"], filterOperator: [], filterValue: ["a", "en"] });
  assert.deepEqual(q.filterField, []);
});

test("an operator without a value keeps its place (isEmpty / isNotEmpty)", () => {
  const q = sanitizeUnsubscribeQuery({
    filterField: ["type", "language"],
    filterOperator: ["isEmpty", "equals"],
    filterValue: ["", "en"],
  });
  assert.deepEqual(q.filterField, ["cb.type", "cb.language"]);
  assert.deepEqual(q.filterOperator, ["isEmpty", "equals"]);
  assert.deepEqual(q.filterValue, ["", "en"]);
});

test("page and pageSize are validated and clamped; the input is not mutated", () => {
  assert.equal(sanitizeUnsubscribeQuery({ page: "abc" }).page, "1");
  assert.equal(sanitizeUnsubscribeQuery({ page: "0" }).page, "1");
  assert.equal(sanitizeUnsubscribeQuery({ page: "-3" }).page, "1");
  assert.equal(sanitizeUnsubscribeQuery({ page: "7" }).page, "7");
  assert.equal(sanitizeUnsubscribeQuery({}).page, "1");

  assert.equal(sanitizeUnsubscribeQuery({ pageSize: "abc" }).pageSize, "25");
  assert.equal(sanitizeUnsubscribeQuery({ pageSize: "0" }).pageSize, "25");
  assert.equal(sanitizeUnsubscribeQuery({ pageSize: "100000" }).pageSize, "100");
  assert.equal(sanitizeUnsubscribeQuery({ pageSize: "50" }).pageSize, "50");
  assert.equal(sanitizeUnsubscribeQuery({ pageSize: "1" }).pageSize, "1");
  assert.equal(sanitizeUnsubscribeQuery({}).pageSize, "25");

  const input = JSON.parse(JSON.stringify(REPORTED));
  const copy = JSON.parse(JSON.stringify(REPORTED));
  sanitizeUnsubscribeQuery(input);
  assert.deepEqual(input, copy);
});
