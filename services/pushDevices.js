"use strict";

// Admin browsers that turned on web push (table admin_push_devices, see sql_versions/).
// Every function takes the better-sqlite3 handle first, so tests can pass an in-memory database.

const FID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_USER_AGENT = 255;
const MAX_ERROR = 500;

// A Firebase Installation ID is a short URL-safe string (22 characters today).
function isValidFid(fid) {
  return typeof fid === "string" && FID_PATTERN.test(fid);
}

// Insert the device, or refresh it when the FID is already stored.
function upsertDevice(db, { fid, adminEmail = null, userAgent = null } = {}) {
  if (!isValidFid(fid)) throw new Error("Invalid fid");
  db.prepare(
    `INSERT INTO admin_push_devices (fid, admin_email, user_agent)
     VALUES (?, ?, ?)
     ON CONFLICT(fid) DO UPDATE SET
       admin_email  = excluded.admin_email,
       user_agent   = excluded.user_agent,
       last_seen_at = datetime('now'),
       last_error   = NULL`
  ).run(
    fid,
    adminEmail || null,
    userAgent ? String(userAgent).slice(0, MAX_USER_AGENT) : null
  );
}

// Returns the number of rows removed (0 when the FID was not stored).
function removeDevice(db, fid) {
  return db.prepare("DELETE FROM admin_push_devices WHERE fid = ?").run(fid).changes;
}

function listFids(db) {
  return db
    .prepare("SELECT fid FROM admin_push_devices ORDER BY id")
    .all()
    .map((row) => row.fid);
}

// Returns the number of rows removed; unknown FIDs are ignored.
function removeFids(db, fids) {
  const del = db.prepare("DELETE FROM admin_push_devices WHERE fid = ?");
  const run = db.transaction((list) => {
    let removed = 0;
    for (const fid of list) removed += del.run(fid).changes;
    return removed;
  });
  return run(fids || []);
}

// Remember the last non-fatal send error for a device (cleared on its next register call).
function recordError(db, fid, message) {
  db.prepare("UPDATE admin_push_devices SET last_error = ? WHERE fid = ?").run(
    String(message ?? "").slice(0, MAX_ERROR),
    fid
  );
}

module.exports = {
  isValidFid,
  upsertDevice,
  removeDevice,
  listFids,
  removeFids,
  recordError,
};
