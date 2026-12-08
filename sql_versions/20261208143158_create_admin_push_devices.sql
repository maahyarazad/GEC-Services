-- Creates admin_push_devices: one row per admin browser that turned on web push notifications.
-- The row holds the browser's Firebase Installation ID (FID); the WhatsApp webhook sends a push to
-- every stored FID when a contact writes a free-text/media reply (button taps are not pushed).
-- Feature: web push for inbound WhatsApp messages (branch 022-whatsapp-push-notifications).
-- Idempotent: CREATE TABLE IF NOT EXISTS, safe to run twice. No dependencies. Safe to run before or
-- after deploying the code (the code only touches the table when push is configured).

CREATE TABLE IF NOT EXISTS admin_push_devices (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  fid          TEXT NOT NULL UNIQUE,                 -- Firebase Installation ID of this browser
  admin_email  TEXT,                                 -- SSO sessions only; NULL for password login
  user_agent   TEXT,                                 -- for the admin to recognise the device
  created_at   DATETIME DEFAULT (datetime('now')),
  last_seen_at DATETIME DEFAULT (datetime('now')),   -- refreshed on every register call
  last_error   TEXT                                  -- last non-fatal send error, NULL when fine
);
