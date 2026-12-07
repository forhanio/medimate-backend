'use strict';
const assert = require('node:assert/strict');
const { once } = require('node:events');
const test = require('node:test');
const express = require('express');
const { createNotificationDeviceRouter } = require('../src/routes/notification-device.routes');

test('push registration and removal require the current owner and do not disclose device tokens', async () => {
  const token = 'synthetic-qa-fcm-device-token';
  const registered = new Map();
  const app = express();
  app.use(express.json());
  app.use('/device', createNotificationDeviceRouter({
    authorize(req, res, next) {
      const uid = req.get('Authorization');
      if (!uid) return res.sendStatus(401);
      req.auth = { uid };
      next();
    },
    async findUser(uid) { return { id: uid }; },
    async execute(sql, [device, owner]) {
      if (sql.includes('DELETE')) {
        assert.match(sql, /WHERE token = \$1 AND user_id = \$2/);
        if (registered.get(device) === owner) registered.delete(device);
      } else {
        assert.match(sql, /WHERE notification_tokens\.user_id = EXCLUDED\.user_id/);
        if (registered.has(device) && registered.get(device) !== owner) return { rowCount: 0 };
        registered.set(device, owner);
      }
      return { rowCount: 1 };
    },
  }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  async function post(path, owner) {
    const headers = { 'Content-Type': 'application/json' };
    if (owner) headers.Authorization = owner;
    const response = await fetch(`http://127.0.0.1:${server.address().port}/device${path}`, {
      method: 'POST', headers, body: JSON.stringify({ token }),
    });
    assert.doesNotMatch(await response.text(), new RegExp(token));
    return response.status;
  }
  try {
    assert.equal(await post('', null), 401);
    assert.equal(await post('', 'owner'), 204);
    assert.equal(await post('', 'other'), 409);
    assert.equal(await post('/remove', 'other'), 204);
    assert.equal(registered.get(token), 'owner');
    assert.equal(await post('/remove', 'owner'), 204);
    assert.equal(registered.size, 0);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
