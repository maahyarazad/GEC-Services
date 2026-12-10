"use strict";

// Query sanitiser for GET /api/unsubscribe-contacts (routes/contact_book.js).
//
// Why this exists: the shared dbService._QuerySqlConverter / _getAll put `filterField[]` and
// `sortField` into the SQL text exactly as received (only the values are bound), and the
// converter cannot qualify them for a join. The endpoint joins `unsubscribe_contacts AS uc` to
// `contact_book AS cb`, and both tables have `phone` (and `id`), so a Phone filter produced
// `phone LIKE ?` and SQLite answered "ambiguous column name: phone" (HTTP 500).
//
// So this route maps the grid's field names to qualified columns itself, and passes the
// converter nothing it has not been told to expect. Unknown fields, operators and keys are
// dropped, the same way the converter already skips an operator it does not know.
//
// Pure module: no imports, no database access.

// Every name the endpoint returns (see UNSUBSCRIBE_COLUMNS in routes/contact_book.js) -> the
// qualified column behind it. `id` is the unsubscribe row, `contact_id` is contact_book.id
// (FR-009: never mix them up).
const UNSUBSCRIBE_FIELDS = Object.freeze({
  id: "uc.id",
  phone: "uc.phone",
  created_at: "uc.created_at",
  contact_id: "cb.id",
  title: "cb.title",
  first_name: "cb.first_name",
  last_name: "cb.last_name",
  gender: "cb.gender",
  language: "cb.language",
  type: "cb.type",
  club_partner_name: "cb.club_partner_name",
  blacklist: "cb.blacklist",
});

// The operators dbService._QuerySqlConverter implements (its operatorMap).
const UNSUBSCRIBE_OPERATORS = Object.freeze([
  "contains",
  "equals",
  "startsWith",
  "endsWith",
  "eq",
  "neq",
  "gt",
  "gte",
  "lt",
  "lte",
  "isEmpty",
  "isNotEmpty",
]);

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100; // the grid offers 25 / 50 / 100

// Own properties only, so "constructor", "__proto__", "toString" never match.
const columnFor = (name) =>
  typeof name === "string" && Object.hasOwn(UNSUBSCRIBE_FIELDS, name)
    ? UNSUBSCRIBE_FIELDS[name]
    : null;

const isOperator = (op) => typeof op === "string" && UNSUBSCRIBE_OPERATORS.includes(op);

// Express (qs) gives an array for `x[]=1`, a plain string for `x=1`, an object for `x[a]=1`.
const toArray = (value) => [].concat(value ?? []);

// A positive integer from a digits-only string, else null.
function positiveInt(value) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 1 ? n : null;
}

/**
 * Build the query object that is handed to dbService._QuerySqlConverter.
 * Returns a new plain object; `query` is never modified. Only these keys can come out:
 *   page, pageSize                      always present (validated, as strings like the converter expects)
 *   sortField, sortOrder                present only when valid (sortField is already qualified, e.g. "uc.created_at")
 *   filterField, filterOperator, filterValue   index-aligned arrays (possibly empty); filterField is qualified
 * Every other key (legacy `filter_*`, `payload_*`, anything unknown) is discarded.
 */
function sanitizeUnsubscribeQuery(query) {
  const q = query !== null && typeof query === "object" ? query : {};

  const fields = toArray(q.filterField);
  const operators = toArray(q.filterOperator);
  const values = toArray(q.filterValue);

  const filterField = [];
  const filterOperator = [];
  const filterValue = [];
  fields.forEach((field, i) => {
    const column = columnFor(field);
    const operator = operators[i];
    const value = values[i];
    if (!column || !isOperator(operator)) return;
    // A value is a string; a missing one (isEmpty / isNotEmpty carry none) becomes "".
    // Arrays and objects are rejected: they would make the statement throw when bound.
    if (value != null && typeof value !== "string") return;
    filterField.push(column);
    filterOperator.push(operator);
    filterValue.push(value ?? "");
  });

  const clean = {
    page: String(positiveInt(q.page) ?? 1),
    pageSize: String(Math.min(positiveInt(q.pageSize) ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE)),
    filterField,
    filterOperator,
    filterValue,
  };

  const sortColumn = columnFor(q.sortField);
  if (sortColumn) clean.sortField = sortColumn;

  const order = typeof q.sortOrder === "string" ? q.sortOrder.toLowerCase() : "";
  if (order === "asc" || order === "desc") clean.sortOrder = order;

  return clean;
}

module.exports = { UNSUBSCRIBE_FIELDS, UNSUBSCRIBE_OPERATORS, sanitizeUnsubscribeQuery };
