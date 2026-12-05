'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const { pool } = require('../src/config/database');
const {
  assertCurrentDatabase,
  getDisposableIntegrationDatabaseName,
} = require('./helpers/integration-database');

const {
  recordDoseOutcomeForUser,
} = require('../src/repositories/dose-log-write.repository');

const OCCURRENCE = '2030-01-15T02:00:00.000Z';

const sleep = (ms) =>
  new Promise(resolve => setTimeout(resolve, ms));

async function safeRollback(client) {
  if (!client) return;
  try {
    await client.query('ROLLBACK');
  } catch {
    // Connection may already be unusable.
  }
}

test('real PostgreSQL concurrent dose writes', {
  timeout: 30000,
}, async (t) => {
  const token = randomUUID().replace(/-/g, '');
  const clients = [];
  let userId;
  let patientId;
  let medicineId;
  let scheduleId;
  let fixturesCommitted = false;
  let pendingWrite = null;
  let aTransaction = false;
  let bTransaction = false;

  let connectionA;
  let connectionB;
  const expectedDatabase = getDisposableIntegrationDatabaseName();

  async function assertDevelopmentDatabase(client) {
    await assertCurrentDatabase(client, expectedDatabase);
  }

  try {
    connectionA = await pool.connect();
    clients.push(connectionA);

    await assertDevelopmentDatabase(connectionA);

    connectionB = await pool.connect();
    clients.push(connectionB);

    await assertDevelopmentDatabase(connectionB);

    const sessionA = await connectionA.query(
      'SELECT pg_backend_pid() AS pid'
    );
    const sessionB = await connectionB.query(
      'SELECT pg_backend_pid() AS pid'
    );

    const pidA = sessionA.rows[0].pid;
    const pidB = sessionB.rows[0].pid;

    assert.notEqual(pidA, pidB);

    // Create isolated temporary fixtures.
    await connectionA.query('BEGIN');
    aTransaction = true;

    const user = await connectionA.query(
      `INSERT INTO public.users
         (username, email, firebase_uid)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [
        `concurrent_${token.slice(0, 12)}`,
        `concurrent_${token}@example.invalid`,
        `concurrent-${token}`,
      ]
    );
    userId = user.rows[0].id;

    const patient = await connectionA.query(
      `INSERT INTO public.patient_profiles
         (user_id, display_name, relationship, timezone)
       VALUES ($1, 'Concurrency Test', 'SELF', 'Asia/Dhaka')
       RETURNING id`,
      [userId]
    );
    patientId = patient.rows[0].id;

    const medicine = await connectionA.query(
      `INSERT INTO public.medicines
         (patient_profile_id, name, stock_quantity, stock_unit)
       VALUES ($1, 'Concurrency Test Medicine', 10, 'tablets')
       RETURNING id`,
      [patientId]
    );
    medicineId = medicine.rows[0].id;

    const schedule = await connectionA.query(
      `INSERT INTO public.dose_schedules
         (
           medicine_id, dose_amount, dose_unit,
           scheduled_time, timezone, frequency_type,
           days_of_week, start_date
         )
       VALUES
         ($1, 1, 'tablet', '08:00',
          'Asia/Dhaka', 'DAILY', NULL, '2030-01-01')
       RETURNING id`,
      [medicineId]
    );
    scheduleId = schedule.rows[0].id;

    await connectionA.query('COMMIT');
    aTransaction = false;
    fixturesCommitted = true;

    // Two independent transactions.
    await connectionA.query('BEGIN');
    aTransaction = true;

    await connectionB.query('BEGIN');
    bTransaction = true;

    await connectionB.query(
      `SET LOCAL lock_timeout = '6000ms'`
    );

    const write = (client) =>
      recordDoseOutcomeForUser(
        scheduleId,
        userId,
        OCCURRENCE,
        'TAKEN',
        {
          transaction: async (callback) => callback(client),
        }
      );

    await t.test('first transaction inserts outcome', async () => {
      const result = await write(connectionA);
      assert.equal(result.kind, 'CREATED');
    });

    // Start the second write while A holds the row lock.
    // Attach a rejection handler immediately.
    pendingWrite = write(connectionB).then(
      value => ({ ok: true, value }),
      error => ({ ok: false, error })
    );

    await t.test('second connection is blocked by first', async () => {
      let blocked = false;

      for (let attempt = 0; attempt < 40; attempt++) {
        const result = await connectionA.query(
          `SELECT $1::integer =
             ANY(pg_blocking_pids($2::integer)) AS blocked`,
          [pidA, pidB]
        );

        if (result.rows[0].blocked) {
          blocked = true;
          break;
        }

        await sleep(50);
      }

      assert.equal(
        blocked,
        true,
        'Second transaction must wait for first'
      );
    });

    // Commit A, allowing B to continue.
    await connectionA.query('COMMIT');
    aTransaction = false;

    await t.test('second write detects committed duplicate', async () => {
      const second = await pendingWrite;
      pendingWrite = null;

      if (!second.ok) throw second.error;

      assert.equal(second.value.kind, 'DUPLICATE');
    });

    await connectionB.query('COMMIT');
    bTransaction = false;

    await t.test('exactly one dose record exists', async () => {
      const result = await connectionA.query(
        `SELECT
           id, status, taken_at
         FROM public.dose_logs
         WHERE dose_schedule_id = $1
           AND scheduled_for = $2::timestamptz`,
        [scheduleId, OCCURRENCE]
      );

      assert.equal(result.rows.length, 1);
      assert.equal(result.rows[0].status, 'TAKEN');
      assert.ok(result.rows[0].taken_at);
    });

  } finally {
    // Release any waiting writer by ending A's transaction.
    if (aTransaction) {
      await safeRollback(connectionA);
      aTransaction = false;
    }

    if (pendingWrite) {
      // The second write has a bounded lock timeout.
      await pendingWrite;
      pendingWrite = null;
    }

    if (bTransaction) {
      await safeRollback(connectionB);
      bTransaction = false;
    }

    // Delete only records created by this test.
    if (fixturesCommitted && connectionA) {
      try {
        await assertDevelopmentDatabase(connectionA);

        await connectionA.query('BEGIN');

        await connectionA.query(
          `DELETE FROM public.dose_logs
           WHERE dose_schedule_id = $1`,
          [scheduleId]
        );

        await connectionA.query(
          `DELETE FROM public.dose_schedules
           WHERE id = $1`,
          [scheduleId]
        );

        await connectionA.query(
          `DELETE FROM public.medicines
           WHERE id = $1`,
          [medicineId]
        );

        await connectionA.query(
          `DELETE FROM public.patient_profiles
           WHERE id = $1`,
          [patientId]
        );

        await connectionA.query(
          `DELETE FROM public.users
           WHERE id = $1`,
          [userId]
        );

        await connectionA.query('COMMIT');
        fixturesCommitted = false;

      } catch (cleanupError) {
        await safeRollback(connectionA);
        console.error(
          'CLEANUP FAILED:',
          cleanupError.message
        );
        console.error(
          'Temporary fixture user ID:',
          userId
        );
        throw cleanupError;
      }
    }

    for (const client of clients.reverse()) {
      client.release();
    }
  }

  await t.test('temporary test fixtures were removed', async () => {
    assert.equal(fixturesCommitted, false);

    const result = await pool.query(
      `SELECT COUNT(*)::int AS count
       FROM public.users
       WHERE id = $1`,
      [userId]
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
