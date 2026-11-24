'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const { pool } = require('../src/config/database');

const {
  recordDoseOutcomeForUser,
} = require(
  '../src/repositories/dose-log-write.repository'
);

const EXPECTED_DB = 'medimate_dev';

test('Dose log write: real PostgreSQL integration', async (t) => {
  const client = await pool.connect();
  let transactionStarted = false;

  const token = randomUUID().replace(/-/g, '');
  const username = `dosewrite_${token.slice(0, 12)}`;

  let userId;
  let otherUserId;
  let scheduleId;

  const occurrence = (day) =>
    `2030-01-${String(day).padStart(2, '0')}T02:00:00.000Z`;

  // Run repository SQL on the same transaction client.
  // Test fixtures therefore remain uncommitted.
  const transaction = async (callback) => callback(client);

  async function record(
    owner,
    date,
    status,
    id = scheduleId
  ) {
    return recordDoseOutcomeForUser(
      id,
      owner,
      date,
      status,
      { transaction }
    );
  }

  try {
    const database = await client.query(
      'SELECT current_database() AS name'
    );

    assert.equal(
      database.rows[0].name,
      EXPECTED_DB,
      'Refusing to write outside medimate_dev'
    );

    // Confirm required database schema before writing.
    const schema = await client.query(`
      SELECT
        to_regclass('public.users') IS NOT NULL AS users_ok,
        to_regclass('public.patient_profiles') IS NOT NULL
          AS patients_ok,
        to_regclass('public.medicines') IS NOT NULL
          AS medicines_ok,
        to_regclass('public.dose_schedules') IS NOT NULL
          AS schedules_ok,
        to_regclass('public.dose_logs') IS NOT NULL
          AS logs_ok
    `);

    assert.ok(
      Object.values(schema.rows[0]).every(Boolean),
      'Required database tables are missing'
    );

    await client.query('BEGIN');
    transactionStarted = true;

    // Create two independent test users.
    const first = await client.query(
      `INSERT INTO public.users
         (username, email, firebase_uid)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [
        username,
        `${username}@example.invalid`,
        `test-${token}`,
      ]
    );

    userId = first.rows[0].id;

    const second = await client.query(
      `INSERT INTO public.users
         (username, email, firebase_uid)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [
        `other_${token.slice(0, 12)}`,
        `other_${token}@example.invalid`,
        `other-test-${token}`,
      ]
    );

    otherUserId = second.rows[0].id;

    const patient = await client.query(
      `INSERT INTO public.patient_profiles
         (user_id, display_name, relationship, timezone)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [userId, 'Integration Patient', 'SELF', 'Asia/Dhaka']
    );

    const medicine = await client.query(
      `INSERT INTO public.medicines
         (patient_profile_id, name, stock_quantity, stock_unit)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [
        patient.rows[0].id,
        'Integration Test Medicine',
        30,
        'tablets',
      ]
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
          'Asia/Dhaka', 'DAILY', NULL, '2030-01-01')
       RETURNING id`,
      [medicine.rows[0].id]
    );

    scheduleId = schedule.rows[0].id;

    await t.test('owner creates TAKEN outcome', async () => {
      const result = await record(
        userId, occurrence(15), 'TAKEN'
      );

      assert.equal(result.kind, 'CREATED');
      assert.equal(result.data.status, 'TAKEN');
      assert.ok(result.data.taken_at);
    });

    await t.test('duplicate occurrence is blocked', async () => {
      const result = await record(
        userId, occurrence(15), 'TAKEN'
      );

      assert.equal(result.kind, 'DUPLICATE');
    });

    await t.test('cross-user write is rejected', async () => {
      const result = await record(
        otherUserId, occurrence(16), 'MISSED'
      );

      assert.equal(result.kind, 'NOT_FOUND');
    });

    await t.test('invalid occurrence is rejected', async () => {
      const result = await record(
        userId,
        '2030-01-16T04:00:00.000Z',
        'TAKEN'
      );

      assert.equal(result.kind, 'INVALID_OCCURRENCE');
    });

    await t.test('MISSED records null taken_at', async () => {
      const result = await record(
        userId, occurrence(16), 'MISSED'
      );

      assert.equal(result.kind, 'CREATED');
      assert.equal(result.data.taken_at, null);
    });

    await t.test('SKIPPED records null taken_at', async () => {
      const result = await record(
        userId, occurrence(17), 'SKIPPED'
      );

      assert.equal(result.kind, 'CREATED');
      assert.equal(result.data.taken_at, null);
    });

    await t.test('inactive schedule blocks writes', async () => {
      await client.query(
        `UPDATE public.dose_schedules
         SET is_active = FALSE
         WHERE id = $1`,
        [scheduleId]
      );

      const result = await record(
        userId, occurrence(18), 'TAKEN'
      );

      assert.equal(result.kind, 'NOT_FOUND');
    });

    await t.test('only three records exist', async () => {
      const result = await client.query(
        `SELECT
           status,
           taken_at
         FROM public.dose_logs
         WHERE dose_schedule_id = $1`,
        [scheduleId]
      );

      assert.equal(result.rows.length, 3);

      const statuses = result.rows
        .map((row) => row.status)
        .sort();

      assert.deepEqual(
        statuses,
        ['MISSED', 'SKIPPED', 'TAKEN']
      );
    });

    // Roll back every fixture and dose outcome.
    await client.query('ROLLBACK');
    transactionStarted = false;

    await t.test('rollback removes all fixtures', async () => {
      const result = await client.query(
        `SELECT COUNT(*)::int AS count
         FROM public.users
         WHERE id = ANY($1::uuid[])`,
        [[userId, otherUserId]]
      );

      assert.equal(result.rows[0].count, 0);
    });

  } finally {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // The connection will be discarded if rollback fails.
        client.release(true);
        return;
      }
    }

    client.release();
  }
});

// Test-only PostgreSQL pool cleanup.
// Close idle connections after all tests in this file complete.
// Do not modify the production database pool configuration.
test.after(async () => {
  await pool.end();
});
