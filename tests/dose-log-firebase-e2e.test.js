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

const ID = '550e8400-e29b-41d4-a716-446655440012';
const OCCURRENCE = '2030-01-15T02:00:00.000Z';

const PATH = `/api/dose-schedules/${ID}/dose-logs`;

const BODY = {
  scheduled_for: OCCURRENCE,
  status: 'TAKEN',
};

function makeApp() {
  const app = express();
  const calls = [];

  app.use(express.json({ limit: '16kb' }));

  const authMiddleware = createRequireAuth({
    findAccountStatus: async () => null,
    requireVerifiedEmail: true,

    verifyToken: async (token) => {
      calls.push(['verifyToken', token]);

      if (token === 'valid-owner') {
        return {
          uid: 'firebase-owner',
          email_verified: true,
          email: 'owner@example.invalid',
        };
      }

      if (token === 'valid-other') {
        return {
          uid: 'firebase-other',
          email_verified: true,
        };
      }

      if (token === 'valid-unsynced') {
        return {
          uid: 'firebase-unsynced',
          email_verified: true,
        };
      }

      if (token === 'unverified') {
        return {
          uid: 'firebase-owner',
          email_verified: false,
        };
      }

      if (token === 'invalid-shape') {
        return {
          email_verified: true,
        };
      }

      if (token === 'database-error') {
        return {
          uid: 'firebase-db-error',
          email_verified: true,
        };
      }

      if (token === 'expired' || token === 'revoked') {
        const error = new Error('Token rejected');

        error.code = token === 'expired'
          ? 'auth/id-token-expired'
          : 'auth/id-token-revoked';

        throw error;
      }

      if (token === 'firebase-unavailable') {
        throw new Error('PRIVATE FIREBASE SDK DETAILS');
      }

      const error = new Error('Invalid token');
      error.code = 'auth/invalid-id-token';
      throw error;
    },
  });

  const findUser = async (uid) => {
    calls.push(['findUser', uid]);

    if (uid === 'firebase-owner') {
      return { id: 'database-owner' };
    }

    if (uid === 'firebase-other') {
      return { id: 'database-other' };
    }

    if (uid === 'firebase-db-error') {
      throw new Error('PRIVATE DATABASE DETAILS');
    }

    return null;
  };

  const reads = {
    async findOwnedDoseSchedule(id, userId) {
      calls.push(['findOwnedSchedule', id, userId]);

      if (id === ID && userId === 'database-owner') {
        return { id, is_active: false };
      }

      return null;
    },

    async listDoseLogsForUser(id, userId) {
      calls.push(['listDoseLogs', id, userId]);

      if (id !== ID || userId !== 'database-owner') {
        throw new Error('Unexpected unauthorized read');
      }

      return [{
        id: 'test-log',
        dose_schedule_id: ID,
        scheduled_for: OCCURRENCE,
        status: 'TAKEN',
        taken_at: '2030-01-15T03:00:00.000Z',
      }];
    },
  };

  const writes = {
    async recordDoseOutcomeForUser(
      id,
      userId,
      scheduledFor,
      status
    ) {
      calls.push([
        'recordDoseOutcome',
        id,
        userId,
        scheduledFor,
        status,
      ]);

      if (id !== ID || userId !== 'database-owner') {
        return { kind: 'NOT_FOUND' };
      }

      if (scheduledFor !== OCCURRENCE) {
        return { kind: 'INVALID_OCCURRENCE' };
      }

      if (status === 'SKIPPED') {
        return { kind: 'DUPLICATE' };
      }

      return {
        kind: 'CREATED',
        data: {
          id: 'test-log',
          dose_schedule_id: ID,
          scheduled_for: scheduledFor,
          status,
          taken_at: status === 'TAKEN'
            ? '2030-01-15T03:00:00.000Z'
            : null,
        },
      };
    },
  };

  app.use(
    '/api/dose-schedules',
    createDoseLogRouter({
      authMiddleware,
      findUser,
      reads,
      writes,
    })
  );

  // A separate schedule endpoint must not pass through
  // Dose Log authentication middleware.
  app.get(
    '/api/dose-schedules',
    authMiddleware,
    (req, res) => res.status(200).json({
      success: true,
    })
  );

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);

    return res.status(error.status || 500).json({
      success: false,
      message: error.status === 503
        ? 'Authentication service unavailable'
        : 'Internal server error',
    });
  });

  return { app, calls };
}

test('Firebase-authenticated Dose Log HTTP security', {
  timeout: 20000,
}, async (t) => {
  const { app, calls } = makeApp();

  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    if (server.listening) return resolve();

    server.once('listening', resolve);
    server.once('error', reject);
  });

  t.after(async () => {
    server.closeIdleConnections?.();

    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });

      server.closeAllConnections?.();
    });
  });

  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  async function request({
    token,
    method = 'GET',
    path = PATH,
    body,
  } = {}) {
    const headers = {};

    if (token !== undefined) {
      headers.authorization = `Bearer ${token}`;
    }

    if (body !== undefined) {
      headers['content-type'] = 'application/json';
    }

    const response = await fetch(baseUrl + path, {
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

  await t.test('verified owner records TAKEN', async () => {
    const result = await request({
      token: 'valid-owner',
      method: 'POST',
      body: BODY,
    });

    assert.equal(result.status, 201);
    assert.equal(result.body.success, true);

    assert.ok(calls.some(
      call =>
        call[0] === 'recordDoseOutcome' &&
        call[2] === 'database-owner'
    ));

    assert.match(
      result.headers.get('cache-control') || '',
      /no-store/i
    );
  });

  await t.test('verified owner reads history', async () => {
    const result = await request({
      token: 'valid-owner',
    });

    assert.equal(result.status, 200);
    assert.equal(result.body.data.length, 1);

    assert.ok(calls.some(
      call =>
        call[0] === 'listDoseLogs' &&
        call[2] === 'database-owner'
    ));
  });

  await t.test('non-owner POST returns 404', async () => {
    const result = await request({
      token: 'valid-other',
      method: 'POST',
      body: BODY,
    });

    assert.equal(result.status, 404);
  });

  await t.test('non-owner GET returns 404', async () => {
    const before = calls.filter(
      call => call[0] === 'listDoseLogs'
    ).length;

    const result = await request({
      token: 'valid-other',
    });

    assert.equal(result.status, 404);

    assert.equal(
      calls.filter(
        call => call[0] === 'listDoseLogs'
      ).length,
      before
    );
  });

  await t.test('expired token returns 401', async () => {
    const result = await request({
      token: 'expired',
    });

    assert.equal(result.status, 401);
  });

  await t.test('revoked token returns 401', async () => {
    const result = await request({
      token: 'revoked',
    });

    assert.equal(result.status, 401);
  });

  await t.test('unverified email returns 403', async () => {
    const before = calls.length;

    const result = await request({
      token: 'unverified',
    });

    assert.equal(result.status, 403);

    assert.equal(
      calls.slice(before).some(
        call => call[0] === 'findUser'
      ),
      false
    );
  });

  await t.test('unsynced account returns 409', async () => {
    const result = await request({
      token: 'valid-unsynced',
    });

    assert.equal(result.status, 409);
  });

  await t.test('invalid decoded identity returns 401', async () => {
    const result = await request({
      token: 'invalid-shape',
    });

    assert.equal(result.status, 401);
  });

  await t.test('duplicate occurrence returns 409', async () => {
    const result = await request({
      token: 'valid-owner',
      method: 'POST',
      body: {
        ...BODY,
        status: 'SKIPPED',
      },
    });

    assert.equal(result.status, 409);
  });

  await t.test('database error is sanitized', async () => {
    const result = await request({
      token: 'database-error',
    });

    assert.equal(result.status, 503);

    assert.doesNotMatch(
      JSON.stringify(result.body),
      /PRIVATE DATABASE/
    );
  });

  await t.test('Firebase errors are sanitized', async () => {
    const result = await request({
      token: 'firebase-unavailable',
    });

    assert.equal(result.status, 503);

    assert.doesNotMatch(
      JSON.stringify(result.body),
      /PRIVATE FIREBASE/
    );
  });

  await t.test('unrelated schedule route authenticates once', async () => {
    const before = calls.filter(
      call => call[0] === 'verifyToken'
    ).length;

    const result = await request({
      token: 'valid-owner',
      path: '/api/dose-schedules',
    });

    assert.equal(result.status, 200);

    const after = calls.filter(
      call => call[0] === 'verifyToken'
    ).length;

    assert.equal(after - before, 1);
  });
});
