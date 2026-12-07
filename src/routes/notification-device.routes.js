'use strict';
const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const { findUserByFirebaseUid } = require('../repositories/user.repository');
const { query } = require('../database/query');

const tokenPattern = /^[A-Za-z0-9_:-]{20,4096}$/;
function createNotificationDeviceRouter({
  authorize = requireAuth,
  findUser = findUserByFirebaseUid,
  execute = query,
} = {}) {
  const router = express.Router();
  router.use(authorize);
  router.use(async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const token = req.body?.token;
    if (typeof token !== 'string' || !tokenPattern.test(token)) {
      return res.status(422).json({ success: false, message: 'Invalid notification device' });
    }
    const owner = await findUser(req.auth.uid);
    if (!owner) return res.status(409).json({ success: false, message: 'Synchronize your account first' });
    req.pushDevice = { token, userId: owner.id };
    next();
  });
  router.post('/', async (req, res) => {
    const { token, userId } = req.pushDevice;
    const result = await execute(`
      INSERT INTO public.notification_tokens (token, user_id, platform)
      VALUES ($1, $2, 'ANDROID')
      ON CONFLICT (token) DO UPDATE SET updated_at = NOW()
        WHERE notification_tokens.user_id = EXCLUDED.user_id
    `, [token, userId]);
    if (!result.rowCount) return res.status(409).json({ success: false, message: 'Unable to register this device' });
    return res.sendStatus(204);
  });
  router.post('/remove', async (req, res) => {
    const { token, userId } = req.pushDevice;
    await execute('DELETE FROM public.notification_tokens WHERE token = $1 AND user_id = $2', [token, userId]);
    return res.sendStatus(204);
  });
  return router;
}

module.exports = { createNotificationDeviceRouter };
