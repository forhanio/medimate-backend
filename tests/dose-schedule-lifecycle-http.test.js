'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const {
  createDoseScheduleRouter,
} = require('../src/routes/dose-schedule.routes');

const scheduleA =
  '550e8400-e29b-41d4-a716-446655440010';

const scheduleB =
  '550e8400-e29b-41d4-a716-446655440011';

function createTestApp() {
  const app = express();
  const calls = [];
  let activeA = true;

  app.use(express.json({ limit: '16kb' }));

  const authMiddleware = (req, res, next) => {
    const uid = req.get('x-qa-user');

    if (!['user-a', 'user-b'].includes(uid)) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
    }

    req.auth = { uid };
    next();
  };

  const schedules = {
    async updateDoseScheduleForUser(id, userId, changes) {
      calls.push(['update', id, userId, changes]);

      if (
        id !== scheduleA ||
        userId !== 'database-a' ||
        !activeA
      ) {
        return null;
      }

      return {
        id,
        ...changes,
        is_active: true,
      };
    },

    async deactivateDoseScheduleForUser(id, userId) {
      calls.push(['deactivate', id, userId]);

      if (
        id !== scheduleA ||
        userId !== 'database-a' ||
        !activeA
      ) {
        return null;
      }

      activeA = false;

      return {
        id,
        is_active: false,
      };
    },
  };

  const findUser = async (uid) => ({
    id: uid === 'user-a'
      ? 'database-a'
      : 'database-b',
  });

  app.use(
    '/api/dose-schedules',
    createDoseScheduleRouter({
      authMiddleware,
      findUser,
      schedules,
    })
  );

  return { app, calls };
}

test('Dose schedule HTTP lifecycle security', async (t) => {
  const { app, calls } = createTestApp();

  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    if (server.listening) return resolve();

    server.once('listening', resolve);
    server.once('error', reject);
  });

  t.after(async () => {
    server.closeIdleConnections?.();

    await new Promise((resolve, reject) => {
      server.close(error => {
        if (error) reject(error);
        else resolve();
      });
    });
  });

  const base = `http://127.0.0.1:${server.address().port}` +
    '/api/dose-schedules';

  async function request({
    method = 'PATCH',
    id = scheduleA,
    suffix = '',
    user = 'user-a',
    body = { dose_amount: 2 },
  } = {}) {
    const headers = {};

    if (user !== null) {
      headers['x-qa-user'] = user;
    }

    if (body !== undefined) {
      headers['content-type'] = 'application/json';
    }

    const response = await fetch(
      `${base}/${id}${suffix}`,
      {
        method,
        headers,
        body: body === undefined
          ? undefined
          : JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      }
    );

    return {
      status: response.status,
      body: await response.json(),
    };
  }

  await t.test('unauthenticated PATCH returns 401', async () => {
    const result = await request({ user: null });
    assert.equal(result.status, 401);
  });

  await t.test('invalid PATCH ID returns 400', async () => {
    const result = await request({ id: 'invalid-id' });
    assert.equal(result.status, 400);
  });

  await t.test('invalid dose amount returns 422', async () => {
    const result = await request({
      body: { dose_amount: -2 },
    });
    assert.equal(result.status, 422);
  });

  await t.test('ownership fields are rejected', async () => {
    const result = await request({
      body: { user_id: 'database-b' },
    });
    assert.equal(result.status, 422);
  });

  await t.test('frequency-only PATCH is rejected', async () => {
    const result = await request({
      body: { frequency_type: 'WEEKLY' },
    });
    assert.equal(result.status, 422);
  });

  await t.test('valid WEEKLY PATCH succeeds', async () => {
    const result = await request({
      body: {
        frequency_type: 'WEEKLY',
        days_of_week: [1, 3, 5],
      },
    });

    assert.equal(result.status, 200);
    assert.equal(result.body.success, true);
    assert.equal(
      result.body.data.frequency_type,
      'WEEKLY'
    );
  });

  await t.test('non-owner PATCH returns 404', async () => {
    const result = await request({
      user: 'user-b',
    });

    assert.equal(result.status, 404);
  });

  await t.test('unknown schedule PATCH returns 404', async () => {
    const result = await request({
      id: scheduleB,
    });

    assert.equal(result.status, 404);
  });

  await t.test('unauthenticated deactivate returns 401', async () => {
    const result = await request({
      method: 'POST',
      suffix: '/deactivate',
      user: null,
      body: undefined,
    });

    assert.equal(result.status, 401);
  });

  await t.test('non-owner deactivate returns 404', async () => {
    const result = await request({
      method: 'POST',
      suffix: '/deactivate',
      user: 'user-b',
      body: undefined,
    });

    assert.equal(result.status, 404);
  });

  await t.test('owner deactivate succeeds', async () => {
    const result = await request({
      method: 'POST',
      suffix: '/deactivate',
      body: undefined,
    });

    assert.equal(result.status, 200);
    assert.equal(result.body.data.is_active, false);
  });

  await t.test('repeated deactivate returns 404', async () => {
    const result = await request({
      method: 'POST',
      suffix: '/deactivate',
      body: undefined,
    });

    assert.equal(result.status, 404);
  });

  await t.test('inactive schedule cannot be updated', async () => {
    const result = await request({
      body: { dose_amount: 3 },
    });

    assert.equal(result.status, 404);

    assert.ok(
      calls.some(call =>
        call[0] === 'update' &&
        call[2] === 'database-a'
      )
    );
  });
});
