'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { pool } = require('../src/config/database');
const { recordedOutcomes } = require('../src/repositories/report.repository');
const { buildSummary } = require('../src/controllers/report.controller');
const { crystalAdherenceXml } = require('../src/services/crystal-adherence-export');
const { assertCurrentDatabase, getDisposableIntegrationDatabaseName } =
  require('./helpers/integration-database');

test('Crystal data respects patient ownership and schedule-local month boundaries in PostgreSQL', async () => {
  const expected = getDisposableIntegrationDatabaseName();
  const client = await pool.connect();
  try {
    await assertCurrentDatabase(client, expected);
    await client.query('BEGIN');
    const synthetic = randomUUID().replaceAll('-', '');
    const { rows: [owner] } = await client.query(
      'INSERT INTO public.users (email, username, firebase_uid) VALUES ($1, $2, $3) RETURNING id',
      [`qa-${synthetic}@example.invalid`, `qa_${synthetic.slice(0, 16)}`, `qa-${synthetic}`]
    );
    const { rows: [patient] } = await client.query(
      `INSERT INTO public.patient_profiles (user_id, display_name, relationship, timezone)
        VALUES ($1, 'Synthetic report profile', 'SELF', 'Asia/Dhaka') RETURNING id`, [owner.id]
    );
    const { rows: [medicine] } = await client.query(
      `INSERT INTO public.medicines (patient_profile_id, name, stock_quantity, stock_unit)
        VALUES ($1, 'Synthetic medicine', 10, 'tablets') RETURNING id`, [patient.id]
    );
    const { rows: [schedule] } = await client.query(
      `INSERT INTO public.dose_schedules
        (medicine_id, dose_amount, dose_unit, scheduled_time, timezone, frequency_type, start_date)
        VALUES ($1, 1, 'tablet', '00:30', 'Asia/Dhaka', 'DAILY', '2026-10-01') RETURNING id`, [medicine.id]
    );
    await client.query(
      `INSERT INTO public.dose_logs (dose_schedule_id, scheduled_for, status, taken_at)
        VALUES ($1, '2026-10-31T18:30:00Z', 'TAKEN', '2026-10-31T18:30:00Z'),
               ($1, '2026-11-29T18:30:00Z', 'MISSED', NULL),
               ($1, '2026-11-30T18:30:00Z', 'SKIPPED', NULL)`, [schedule.id]
    );
    const window = ['2026-11-01', '2026-11-30'];
    assert.deepEqual(await recordedOutcomes(patient.id, randomUUID(), ...window, client), []);
    const rows = await recordedOutcomes(patient.id, owner.id, ...window, client);
    assert.deepEqual(rows, [
      { day: '2026-11-01', status: 'TAKEN', count: 1 },
      { day: '2026-11-30', status: 'MISSED', count: 1 },
    ]);
    const summary = buildSummary(rows, ...window, patient.id);
    const xml = crystalAdherenceXml('2026-11', summary.daily);
    assert.match(xml, /<OutcomeDate>2026-11-01<\/OutcomeDate>\s+<Taken>1/);
    assert.match(xml, /<OutcomeDate>2026-11-30<\/OutcomeDate>\s+<Taken>0<\/Taken>\s+<Missed>1/);
    assert.doesNotMatch(xml, /<Skipped>1<\/Skipped>/);
  } finally {
    await client.query('ROLLBACK');
    client.release();
    await pool.end();
  }
});
