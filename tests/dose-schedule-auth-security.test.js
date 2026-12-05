'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const {
  createRequireAuth,
} = require('../src/middleware/auth.middleware');

const {
  createDoseScheduleRouter,
} = require('../src/routes/dose-schedule.routes');

const medicineId =
  '550e8400-e29b-41d4-a716-446655440010';

const scheduleId =
  '550e8400-e29b-41d4-a716-446655440012';

function makeApp() {
  const app = express();

  const calls = [];

  app.use(express.json({ limit: '16kb' }));

  const authMiddleware = createRequireAuth({
    findAccountStatus: async () => null,
    verifyToken: async (token) => {
      calls.push(['verifyToken', token]);

      if (token === 'valid-a') {
        return {
          uid: 'firebase-user-a',
          email_verified: true,
          email: 'qa-a@example.invalid',
        };
      }

      if (token === 'valid-b') {
        return {
          uid: 'firebase-user-b',
          email_verified: true,
          email: 'qa-b@example.invalid',
        };
      }

      if (token === 'unverified') {
        return {
          uid: 'firebase-user-a',
          email_verified: false,
        };
      }

      if (token === 'invalid-shape') {
        return { email_verified: true };
      }

      if (token === 'expired') {
        const error = new Error('expired');
        error.code = 'auth/id-token-expired';
        throw error;
      }

      if (token === 'firebase-unavailable') {
        throw new Error(
          'PRIVATE FIREBASE SDK CONFIGURATION'
        );
      }

      const error = new Error('invalid token');
      error.code = 'auth/invalid-id-token';
      throw error;
    },

    requireVerifiedEmail: true,
  });

  const router = createDoseScheduleRouter({
    authMiddleware,

    findUser: async (uid) => {
      calls.push(['findUser', uid]);

      if (uid === 'firebase-user-a') {
        return { id: 'database-user-a' };
      }

      if (uid === 'firebase-user-b') {
        return { id: 'database-user-b' };
      }

      return null;
    },

    medicines: {
      findMedicineByIdForUser: async (id, userId) => {
        calls.push(['findMedicine', id, userId]);

        if (
          id === medicineId &&
          userId === 'database-user-a'
        ) {
          return { id, is_active: true };
        }

        return null;
      },
    },

    schedules: {
      createDoseScheduleForUser: async (
        id, userId, data
      ) => {
        calls.push(['create', id, userId]);

        if (
          id !== medicineId ||
          userId !== 'database-user-a'
        ) {
          return null;
        }

        return {
          id: scheduleId,
          medicine_id: id,
          dose_amount: data.dose_amount,
        };
      },

      listDoseSchedulesForMedicine: async (
        id, userId
      ) => {
        calls.push(['list', id, userId]);

        if (
          id === medicineId &&
          userId === 'database-user-a'
        ) {
          return [{ id: scheduleId }];
        }

        return [];
      },

      findDoseScheduleByIdForUser: async (
        id, userId
      ) => {
        calls.push(['find', id, userId]);

        if (
          id === scheduleId &&
          userId === 'database-user-a'
        ) {
          return { id };
        }

        return null;
      },
    },
  });

  app.use('/api/dose-schedules', router);

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);

    return res.status(error.status || 500).json({
      success: false,
      message: error.message ===
        'Authentication service unavailable'
        ? error.message
        : 'Internal server error',
    });
  });

  return { app, calls };
}

function validBody() {
  return {
    medicine_id: medicineId,
    dose_amount: 1,
    dose_unit: 'tablet',
    scheduled_time: '08:30',
    timezone: 'Asia/Dhaka',
    frequency_type: 'DAILY',
    start_date: '2026-11-21',
  };
}

test(
  'production Firebase middleware: dose schedule security',
  async (t) => {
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
      });
    });

    const { port } = server.address();

    const baseUrl =
      `http://127.0.0.1:${port}/api/dose-schedules`;

    async function request({
      path = `?medicine_id=${medicineId}`,
      token,
      authorization,
      method = 'GET',
      body,
    } = {}) {
      const headers = {};

      if (authorization !== undefined) {
        headers.authorization = authorization;
      } else if (token !== undefined) {
        headers.authorization = `Bearer ${token}`;
      }

      if (body !== undefined) {
        headers['content-type'] = 'application/json';
      }

      const result = await fetch(baseUrl + path, {
        method,
        headers,
        body: body === undefined
          ? undefined
          : JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      });

      return {
        status: result.status,
        body: await result.json(),
      };
    }

    await t.test(
      'missing authorization returns 401',
      async () => {
        const result = await request();

        assert.equal(result.status, 401);
      }
    );

    await t.test(
      'malformed Bearer header returns 401',
      async () => {
        const result = await request({
          authorization: 'Basic fake',
        });

        assert.equal(result.status, 401);
      }
    );

    await t.test(
      'expired Firebase ID token returns 401',
      async () => {
        const result = await request({
          token: 'expired',
        });

        assert.equal(result.status, 401);
      }
    );

    await t.test(
      'invalid decoded token returns 401',
      async () => {
        const result = await request({
          token: 'invalid-shape',
        });

        assert.equal(result.status, 401);
      }
    );

    await t.test(
      'unverified email returns 403',
      async () => {
        const before = calls.length;

        const result = await request({
          token: 'unverified',
        });

        assert.equal(result.status, 403);

        assert.equal(
          calls.slice(before).some(
            (call) => call[0] === 'findUser'
          ),
          false
        );
      }
    );

    await t.test(
      'verified owner can list own schedules',
      async () => {
        const result = await request({
          token: 'valid-a',
        });

        assert.equal(result.status, 200);
        assert.equal(result.body.success, true);
        assert.equal(result.body.data.length, 1);
      }
    );

    await t.test(
      'verified non-owner receives 404',
      async () => {
        const result = await request({
          token: 'valid-b',
        });

        assert.equal(result.status, 404);
      }
    );

    await t.test(
      'verified owner can create valid schedule',
      async () => {
        const result = await request({
          path: '',
          token: 'valid-a',
          method: 'POST',
          body: validBody(),
        });

        assert.equal(result.status, 201);
        assert.equal(result.body.data.id, scheduleId);
      }
    );

    await t.test(
      'verified non-owner cannot create schedule',
      async () => {
        const result = await request({
          path: '',
          token: 'valid-b',
          method: 'POST',
          body: validBody(),
        });

        assert.equal(result.status, 404);
      }
    );

    await t.test(
      'Firebase service errors are sanitized',
      async () => {
        const result = await request({
          token: 'firebase-unavailable',
        });

        assert.equal(result.status, 503);

        assert.equal(
          JSON.stringify(result.body).includes(
            'PRIVATE FIREBASE'
          ),
          false
        );
      }
    );
  }
);
