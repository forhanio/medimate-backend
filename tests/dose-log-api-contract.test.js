'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const {
  createRequireAuth,
} = require('../src/middleware/auth.middleware');

const {
  createDoseLogRouter,
} = require('../src/routes/dose-log.routes');

const SCHEDULE_ID =
  '11111111-1111-4111-8111-111111111111';

const OCCURRENCE =
  '2030-01-15T02:00:00.000Z';

const LOG_ID =
  '22222222-2222-4222-8222-222222222222';

const LOG_FIELDS = [
  'id',
  'dose_schedule_id',
  'scheduled_for',
  'status',
  'taken_at',
  'created_at',
  'updated_at',
].sort();

const logRecord = Object.freeze({
  id: LOG_ID,
  dose_schedule_id: SCHEDULE_ID,
  scheduled_for: OCCURRENCE,
  status: 'TAKEN',
  taken_at: '2030-01-15T02:01:00.000Z',
  created_at: '2030-01-15T02:01:00.000Z',
  updated_at: '2030-01-15T02:01:00.000Z',
});

const validBody = Object.freeze({
  scheduled_for: OCCURRENCE,
  status: 'TAKEN',
});

function assertNoStore(response) {
  assert.match(
    response.headers.get('cache-control') || '',
    /(?:^|[, ])no-store(?:$|[, ])/i,
    'Dose Log HTTP response must disable caching'
  );
}

function assertSafeError(response) {
  assert.equal(response.body.success, false);

  assert.equal(
    typeof response.body.message,
    'string'
  );

  assert.equal(
    Object.hasOwn(response.body, 'data'),
    false,
    'Error responses must not contain dose data'
  );

  assert.doesNotMatch(
    JSON.stringify(response.body),
    /database-password|firebase-secret|SELECT \*/i
  );

  assertNoStore(response);
}

test('Dose Log final HTTP API contract', async t => {
  let authenticationCalls = 0;

  const authMiddleware = createRequireAuth({
    findAccountStatus: async () => null,
    requireVerifiedEmail: true,

    verifyToken: async token => {
      authenticationCalls += 1;

      if (token === 'expired') {
        const error = new Error('expired');
        error.code = 'auth/id-token-expired';
        throw error;
      }

      if (token === 'service-error') {
        throw new Error('firebase-secret');
      }

      if (![
        'owner',
        'other',
        'unsynced',
        'unverified',
        'db-error',
      ].includes(token)) {
        const error = new Error('invalid');
        error.code = 'auth/invalid-id-token';
        throw error;
      }

      return {
        uid: token,
        email_verified: token !== 'unverified',
      };
    },
  });

  const findUser = async uid => {
    if (uid === 'owner' || uid === 'unverified') {
      return { id: 'owner-db-id' };
    }

    if (uid === 'other') {
      return { id: 'other-db-id' };
    }

    if (uid === 'db-error') {
      throw new Error('database-password SELECT *');
    }

    return null;
  };

  const reads = {
    findOwnedDoseSchedule: async (
      scheduleId,
      userId
    ) => {
      if (
        scheduleId !== SCHEDULE_ID ||
        userId !== 'owner-db-id'
      ) {
        return null;
      }

      return {
        id: SCHEDULE_ID,
        is_active: false,
      };
    },

    listDoseLogsForUser: async (
      scheduleId,
      userId
    ) => {
      assert.equal(scheduleId, SCHEDULE_ID);
      assert.equal(userId, 'owner-db-id');

      return [{ ...logRecord }];
    },
  };

  const writes = {
    recordDoseOutcomeForUser: async (
      scheduleId,
      userId,
      scheduledFor,
      status
    ) => {
      assert.equal(scheduleId, SCHEDULE_ID);
      assert.equal(scheduledFor, OCCURRENCE);

      if (userId !== 'owner-db-id') {
        return { kind: 'NOT_FOUND' };
      }

      if (status === 'SKIPPED') {
        return { kind: 'DUPLICATE' };
      }

      return {
        kind: 'CREATED',
        data: { ...logRecord },
      };
    },
  };

  const app = express();

  app.use(express.json({ limit: '16kb' }));

  app.use(
    '/api/dose-schedules',
    createDoseLogRouter({
      authMiddleware,
      findUser,
      reads,
      writes,
    })
  );

  // Compatibility probe: an unrelated schedule
  // endpoint mounted after the Dose Log router.
  app.get(
    '/api/dose-schedules/:id',
    authMiddleware,
    (req, res) => res.status(200).json({
      success: true,
      schedule_id: req.params.id,
    })
  );

  app.use((error, req, res, next) => {
    if (res.headersSent) {
      return next(error);
    }

    return res.status(error.status || 500).json({
      success: false,
      message: 'Service unavailable',
    });
  });

  const server = app.listen(0, '127.0.0.1');

  t.after(async () => {
    server.closeAllConnections?.();

    await new Promise((resolve, reject) => {
      server.close(error => {
        if (error) reject(error);
        else resolve();
      });
    });
  });

  await new Promise((resolve, reject) => {
    if (server.listening) return resolve();

    server.once('listening', resolve);
    server.once('error', reject);
  });

  const address = server.address();

  const base =
    `http://127.0.0.1:${address.port}`;

  const path =
    `/api/dose-schedules/${SCHEDULE_ID}/dose-logs`;

  async function request({
    method = 'GET',
    bearer = 'owner',
    route = path,
    body,
  } = {}) {
    const headers = {};

    if (bearer !== null) {
      headers.authorization = `Bearer ${bearer}`;
    }

    if (body !== undefined) {
      headers['content-type'] = 'application/json';
    }

    const response = await fetch(base + route, {
      method,
      headers,
      body: body === undefined
        ? undefined
        : JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });

    return {
      status: response.status,
      headers: response.headers,
      body: await response.json(),
    };
  }

  await t.test('POST returns exact safe record fields', async () => {
    const result = await request({
      method: 'POST',
      body: validBody,
    });

    assert.equal(result.status, 201);
    assert.equal(result.body.success, true);
    assert.equal(
      result.body.message,
      'Dose outcome recorded'
    );

    assert.deepEqual(
      Object.keys(result.body.data).sort(),
      LOG_FIELDS
    );

    assert.equal(result.body.data.status, 'TAKEN');
    assertNoStore(result);
  });

  await t.test('GET returns history array and safe fields', async () => {
    const result = await request();

    assert.equal(result.status, 200);
    assert.equal(result.body.success, true);
    assert.ok(Array.isArray(result.body.data));
    assert.equal(result.body.data.length, 1);

    assert.deepEqual(
      Object.keys(result.body.data[0]).sort(),
      LOG_FIELDS
    );

    assertNoStore(result);
  });

  await t.test('missing token returns 401', async () => {
    const result = await request({
      bearer: null,
    });

    assert.equal(result.status, 401);
    assertSafeError(result);
  });

  await t.test('unauthenticated POST returns 401', async () => {
    const result = await request({
      method: 'POST',
      bearer: null,
      body: validBody,
    });

    assert.equal(result.status, 401);
    assertSafeError(result);
  });

  await t.test('invalid Bearer token returns 401', async () => {
    const result = await request({
      bearer: 'invalid-token',
    });

    assert.equal(result.status, 401);
    assertSafeError(result);
  });

  await t.test('expired Firebase token returns 401', async () => {
    const result = await request({
      bearer: 'expired',
    });

    assert.equal(result.status, 401);
    assertSafeError(result);
  });

  await t.test('unverified email returns 403', async () => {
    const result = await request({
      bearer: 'unverified',
    });

    assert.equal(result.status, 403);
    assertSafeError(result);
  });

  await t.test('unsynced account returns 409', async () => {
    const result = await request({
      bearer: 'unsynced',
    });

    assert.equal(result.status, 409);
    assertSafeError(result);
  });

  await t.test('non-owner POST returns 404', async () => {
    const result = await request({
      method: 'POST',
      bearer: 'other',
      body: validBody,
    });

    assert.equal(result.status, 404);
    assertSafeError(result);
  });

  await t.test('non-owner GET returns 404', async () => {
    const result = await request({
      bearer: 'other',
    });

    assert.equal(result.status, 404);
    assertSafeError(result);
  });

  await t.test('duplicate occurrence returns 409', async () => {
    const result = await request({
      method: 'POST',
      body: {
        ...validBody,
        status: 'SKIPPED',
      },
    });

    assert.equal(result.status, 409);
    assertSafeError(result);
  });

  await t.test('invalid schedule UUID returns 400', async () => {
    const result = await request({
      route: '/api/dose-schedules/not-a-uuid/dose-logs',
    });

    assert.equal(result.status, 400);
    assertSafeError(result);
  });

  await t.test('unexpected query returns 400', async () => {
    const result = await request({
      route: `${path}?user_id=someone-else`,
    });

    assert.equal(result.status, 400);
    assertSafeError(result);
  });

  await t.test('PENDING outcome returns 422', async () => {
    const result = await request({
      method: 'POST',
      body: {
        ...validBody,
        status: 'PENDING',
      },
    });

    assert.equal(result.status, 422);
    assertSafeError(result);
  });

  await t.test('client ownership field returns 422', async () => {
    const result = await request({
      method: 'POST',
      body: {
        ...validBody,
        user_id: 'other-db-id',
      },
    });

    assert.equal(result.status, 422);
    assertSafeError(result);
  });

  await t.test('database error returns sanitized 503', async () => {
    const result = await request({
      bearer: 'db-error',
    });

    assert.equal(result.status, 503);
    assertSafeError(result);
  });

  await t.test('Firebase service error returns 503', async () => {
    const result = await request({
      bearer: 'service-error',
    });

    assert.equal(result.status, 503);
    assertSafeError(result);
  });

  await t.test('schedule route authenticates only once', async () => {
    const before = authenticationCalls;

    const result = await request({
      route: `/api/dose-schedules/${SCHEDULE_ID}`,
    });

    assert.equal(result.status, 200);
    assert.equal(result.body.success, true);
    assert.equal(result.body.schedule_id, SCHEDULE_ID);

    assert.equal(
      authenticationCalls - before,
      1,
      'Dose Log router must not authenticate other routes'
    );
  });
});
