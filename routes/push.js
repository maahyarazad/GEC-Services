const express = require("express");
const router = express.Router();
const dbService = require("../services/dbService");
const { isValidFid, upsertDevice, removeDevice } = require("../services/pushDevices");

const db = dbService.getDB();

// Web push devices (spec 022). Both routes live under /api/, which server.js already restricts to
// signed-in full-tier admins, so there is no auth code here.

// Register or refresh this browser. The FID comes from the Firebase SDK (onRegistered).
router.post("/api/push/devices", (req, res) => {
  try {
    const { fid } = req.body || {};
    if (!isValidFid(fid)) {
      return res.status(400).json({ status: false, message: "Invalid fid" });
    }

    upsertDevice(db, {
      fid,
      adminEmail: req.user?.email, // SSO sessions only; the password login has no email
      userAgent: req.get("user-agent"),
    });
    return res.status(200).json({ status: true });
  } catch (error) {
    console.error(`${Date.now()} - Register push device error:`, error);
    return res.status(500).json({ status: false, message: "Server error" });
  }
});

// Remove this browser (notifications turned off, or admin logout). Idempotent.
router.delete("/api/push/devices/:fid", (req, res) => {
  try {
    const { fid } = req.params;
    if (!isValidFid(fid)) {
      return res.status(400).json({ status: false, message: "Invalid fid" });
    }

    const removed = removeDevice(db, fid);
    return res.status(200).json({ status: true, removed });
  } catch (error) {
    console.error(`${Date.now()} - Remove push device error:`, error);
    return res.status(500).json({ status: false, message: "Server error" });
  }
});

module.exports = router;
