'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { randomUUID } = require('node:crypto');

const { pool } = require('../src/config/database');
const {
  assertCurrentDatabase,
  getDisposableIntegrationDatabaseName,
} = require('./helpers/integration-database');

const {
  createRequireAuth,
} = require('../src/middleware/auth.middleware');

const {
  createDoseLogRouter,
} = require('../src/routes/dose-log.routes');

const {
  findUserByFirebaseUid,
} = require('../src/repositories/user.repository');

const readRepository = require(
  '../src/repositories/dose-log.repository'
);

const writeRepository = require(
  '../src/repositories/dose-log-write.repository'
);

const OCCURRENCE = '2030-01-15T02:00:00.000Z';
const INVALID_OCCURRENCE = '2030-01-15T03:00:00.000Z';

test('Dose Log HTTP + real PostgreSQL transaction', {
  timeout: 30000,
}, async t => {
  let client;
  let server;
  let transactionOpen = false;

  let ownerId;
  let otherId;
  let scheduleId;

  const token = randomUUID().replace(/-/g, '');

  try {
    const expectedDatabase = getDisposableIntegrationDatabaseName();
    client = await pool.connect();
    await assertCurrentDatabase(client, expectedDatabase);

    await client.query('BEGIN');
    transactionOpen = true;

    const owner = await client.query(
      `INSERT INTO public.users
         (username, email, firebase_uid)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [
        `http_owner_${token.slice(0, 12)}`,
        `http_owner_${token}@example.invalid`,
        `http-owner-${token}`,
      ]
    );

    ownerId = owner.rows[0].id;

    const other = await client.query(
      `INSERT INTO public.users
         (username, email, firebase_uid)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [
        `http_other_${token.slice(0, 12)}`,
        `http_other_${token}@example.invalid`,
        `http-other-${token}`,
      ]
    );

    otherId = other.rows[0].id;

    const patient = await client.query(
      `INSERT INTO public.patient_profiles
         (user_id, display_name, relationship, timezone)
       VALUES ($1, 'HTTP Integration Test',
               'SELF', 'Asia/Dhaka')
       RETURNING id`,
      [ownerId]
    );

    const medicine = await client.query(
      `INSERT INTO public.medicines
         (patient_profile_id, name,
          stock_quantity, stock_unit)
       VALUES ($1, 'HTTP Integration Test Medicine',
               10, 'tablets')
       RETURNING id`,
      [patient.rows[0].id]
    );

    const schedule = await client.query(
      `INSERT INTO public.dose_schedules
         (
           medicine_id,
           dose_amount,
           dose_unit,
           scheduled_time,
           timezone,
           frequency_type,
           days_of_week,
           start_date
         )
       VALUES
         ($1, 1, 'tablet', '08:00',
          'Asia/Dhaka', 'DAILY', NULL,
          '2030-01-01')
       RETURNING id`,
      [medicine.rows[0].id]
    );

    scheduleId = schedule.rows[0].id;

    // Execute actual repository SQL using the same
    // uncommitted PostgreSQL transaction connection.
    const db = {
      query: (...args) => client.query(...args),
    };

    const authMiddleware = createRequireAuth({
      requireVerifiedEmail: true,

      verifyToken: async suppliedToken => {
        if (suppliedToken === 'owner') {
          return {
            uid: `http-owner-${token}`,
            email_verified: true,
          };
        }

        if (suppliedToken === 'other') {
          return {
            uid: `http-other-${token}`,
            email_verified: true,
          };
        }

        if (suppliedToken === 'unsynced') {
          return {
            uid: `http-unsynced-${token}`,
            email_verified: true,
          };
        }

        if (suppliedToken === 'unverified') {
          return {
            uid: `http-owner-${token}`,
            email_verified: false,
          };
        }

        if (suppliedToken === 'expired') {
          const error = new Error('Expired token');
          error.code = 'auth/id-token-expired';
          throw error;
        }

        const error = new Error('Invalid token');
        error.code = 'auth/invalid-id-token';
        throw error;
      },
    });

    const app = express();

    app.use(express.json({ limit: '16kb' }));

    app.use(
      '/api/dose-schedules',
      createDoseLogRouter({
        authMiddleware,

        findUser: uid =>
          findUserByFirebaseUid(uid, db),

        reads: {
          findOwnedDoseSchedule: (id, userId) =>
            readRepository.findOwnedDoseSchedule(
              id, userId, db
            ),

          listDoseLogsForUser: (id, userId) =>
            readRepository.listDoseLogsForUser(
              id, userId, db
            ),
        },

        writes: {
          recordDoseOutcomeForUser: (
            id, userId, scheduledFor, status
          ) =>
            writeRepository.recordDoseOutcomeForUser(
              id,
              userId,
              scheduledFor,
              status,
              {
                transaction: async callback =>
                  callback(client),
              }
            ),
        },
      })
    );

    app.use((error, req, res, next) => {
      if (res.headersSent) return next(error);

      return res.status(error.status || 500).json({
        success: false,
        message: 'Request failed',
      });
    });

    server = app.listen(0, '127.0.0.1');

    await new Promise((resolve, reject) => {
      if (server.listening) return resolve();

      server.once('listening', resolve);
      server.once('error', reject);
    });

    const address = server.address();

    const baseUrl =
      `http://127.0.0.1:${address.port}`;

    const path =
      `/api/dose-schedules/${scheduleId}/dose-logs`;

    async function request({
      method = 'GET',
      bearer = 'owner',
      body,
    } = {}) {
      const headers = {};

      if (bearer !== null) {
        headers.authorization = `Bearer ${bearer}`;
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

    const payload = {
      scheduled_for: OCCURRENCE,
      status: 'TAKEN',
    };

    await t.test('owner records TAKEN in PostgreSQL', async () => {
      const result = await request({
        method: 'POST',
        body: payload,
      });

      assert.equal(result.status, 201);
      assert.equal(result.body.success, true);

      const stored = await client.query(
        `SELECT status, taken_at
         FROM public.dose_logs
         WHERE dose_schedule_id = $1
           AND scheduled_for = $2::timestamptz`,
        [scheduleId, OCCURRENCE]
      );

      assert.equal(stored.rows.length, 1);
      assert.equal(stored.rows[0].status, 'TAKEN');
      assert.ok(stored.rows[0].taken_at);
    });

    await t.test('duplicate POST returns 409', async () => {
      const result = await request({
        method: 'POST',
        body: payload,
      });

      assert.equal(result.status, 409);

      const count = await client.query(
        `SELECT COUNT(*)::int AS count
         FROM public.dose_logs
         WHERE dose_schedule_id = $1`,
        [scheduleId]
      );

      assert.equal(count.rows[0].count, 1);
    });

    await t.test('owner reads stored history', async () => {
      const result = await request();

      assert.equal(result.status, 200);
      assert.equal(result.body.success, true);
      assert.equal(result.body.data.length, 1);
      assert.equal(result.body.data[0].status, 'TAKEN');

      assert.match(
        result.headers.get('cache-control') || '',
        /no-store/i
      );
    });

    await t.test('non-owner POST returns 404', async () => {
      const result = await request({
        bearer: 'other',
        method: 'POST',
        body: payload,
      });

      assert.equal(result.status, 404);
    });

    await t.test('non-owner GET returns 404', async () => {
      const result = await request({
        bearer: 'other',
      });

      assert.equal(result.status, 404);
    });

    await t.test('invalid occurrence returns 422', async () => {
      const result = await request({
        method: 'POST',
        body: {
          ...payload,
          scheduled_for: INVALID_OCCURRENCE,
        },
      });

      assert.equal(result.status, 422);
    });

    await t.test('unverified email returns 403', async () => {
      const result = await request({
        bearer: 'unverified',
      });

      assert.equal(result.status, 403);
    });

    await t.test('expired token returns 401', async () => {
      const result = await request({
        bearer: 'expired',
      });

      assert.equal(result.status, 401);
    });

    await t.test('unsynced user returns 409', async () => {
      const result = await request({
        bearer: 'unsynced',
      });

      assert.equal(result.status, 409);
    });

    await t.test('invalid body returns 422', async () => {
      const result = await request({
        method: 'POST',
        body: {
          ...payload,
          user_id: otherId,
        },
      });

      assert.equal(result.status, 422);
    });

    await client.query(
      `UPDATE public.dose_schedules
       SET is_active = FALSE
       WHERE id = $1`,
      [scheduleId]
    );

    await t.test('inactive schedule keeps readable history', async () => {
      const result = await request();

      assert.equal(result.status, 200);
      assert.equal(result.body.data.length, 1);
    });

    await t.test('inactive schedule rejects new outcome', async () => {
      const result = await request({
        method: 'POST',
        body: {
          ...payload,
          scheduled_for: '2030-01-16T02:00:00.000Z',
        },
      });

      assert.equal(result.status, 404);
    });

  } finally {
    if (server) {
      server.closeAllConnections?.();

      await new Promise((resolve, reject) => {
        server.close(error => {
          if (error) reject(error);
          else resolve();
        });
      }).catch(error => {
        console.error('HTTP server cleanup:', error.message);
      });
    }

    if (client) {
      try {
        if (transactionOpen) {
          await client.query('ROLLBACK');
          transactionOpen = false;
        }
      } finally {
        client.release();
      }
    }
  }

  await t.test('transaction rollback removed fixtures', async () => {
    const result = await pool.query(
      `SELECT COUNT(*)::int AS count
       FROM public.users
       WHERE id = $1 OR id = $2`,
      [ownerId, otherId]
    );

    assert.equal(result.rows[0].count, 0);
  });
});

// Test-only PostgreSQL pool cleanup.
// Release idle PostgreSQL sockets when this test file finishes.
// Production pool configuration remains unchanged.
test.after(async () => {
  await pool.end();
});
