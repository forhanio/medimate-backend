'use strict';

function parseAdminFirebaseUids(value = process.env.ADMIN_FIREBASE_UIDS) {
  if (!value || !value.trim()) return new Set();
  return new Set(
    value.split(',').map((uid) => uid.trim()).filter(Boolean)
  );
}

function createRequireAdmin({
  adminFirebaseUids = parseAdminFirebaseUids(),
} = {}) {
  const allowedUids = adminFirebaseUids instanceof Set
    ? adminFirebaseUids
    : new Set(adminFirebaseUids);

  return function requireAdmin(req, res, next) {
    const uid = req.auth?.uid;
    if (typeof uid !== 'string' || !uid) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
    }
    if (!allowedUids.has(uid)) {
      return res.status(403).json({
        success: false,
        message: 'Administrator access required',
      });
    }
    return next();
  };
}

module.exports = { createRequireAdmin, parseAdminFirebaseUids };
