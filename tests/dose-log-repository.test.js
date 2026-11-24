'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  findOwnedDoseSchedule,
  listDoseLogsForUser,
} = require('../src/repositories/dose-log.repository');

const scheduleId =
  '550e8400-e29b-41d4-a716-446655440001';

const userId =
  '550e8400-e29b-41d4-a716-446655440002';

function mockDb(rows = []) {
  const calls = [];

  return {
    calls,
    async query(sql, values) {
      calls.push({ sql, values });
      return { rows };
    },
  };
}

test('find returns owned schedule', async () => {
  const row = {
    id: scheduleId,
    is_active: true,
    start_date: '2026-11-21',
    end_date: null,
  };

  const db = mockDb([row]);

  const result = await findOwnedDoseSchedule(
    scheduleId,
    userId,
    db
  );

  assert.deepEqual(result, row);
});

test('find returns null for inaccessible schedule', async () => {
  const db = mockDb([]);

  const result = await findOwnedDoseSchedule(
    scheduleId,
    userId,
    db
  );

  assert.equal(result, null);
});

test('find enforces ownership in SQL', async () => {
  const db = mockDb([]);

  await findOwnedDoseSchedule(
    scheduleId,
    userId,
    db
  );

  const { sql, values } = db.calls[0];

  assert.match(sql, /p\.user_id = \$2/);
  assert.match(sql, /s\.id = \$1/);
  assert.match(sql, /JOIN public\.patient_profiles/);

  assert.deepEqual(values, [
    scheduleId,
    userId,
  ]);
});

test('find returns date columns as text', async () => {
  const db = mockDb([]);

  await findOwnedDoseSchedule(
    scheduleId,
    userId,
    db
  );

  const { sql } = db.calls[0];

  assert.match(
    sql,
    /s\.start_date::text AS start_date/
  );

  assert.match(
    sql,
    /s\.end_date::text AS end_date/
  );

  assert.match(
    sql,
    /s\.scheduled_time::text AS scheduled_time/
  );
});

test('find includes inactive schedules for history', async () => {
  const db = mockDb([]);

  await findOwnedDoseSchedule(
    scheduleId,
    userId,
    db
  );

  assert.doesNotMatch(
    db.calls[0].sql,
    /s\.is_active\s*=\s*TRUE/
  );
});

test('list returns dose history', async () => {
  const rows = [
    { id: 'log-2', status: 'TAKEN' },
    { id: 'log-1', status: 'MISSED' },
  ];

  const db = mockDb(rows);

  const result = await listDoseLogsForUser(
    scheduleId,
    userId,
    db
  );

  assert.deepEqual(result, rows);
});

test('list returns empty array for unowned schedule', async () => {
  const db = mockDb([]);

  const result = await listDoseLogsForUser(
    scheduleId,
    userId,
    db
  );

  assert.deepEqual(result, []);
});

test('list ownership is enforced by SQL', async () => {
  const db = mockDb([]);

  await listDoseLogsForUser(
    scheduleId,
    userId,
    db
  );

  const { sql, values } = db.calls[0];

  assert.match(sql, /p\.user_id = \$2/);
  assert.match(sql, /l\.dose_schedule_id = \$1/);

  assert.match(
    sql,
    /JOIN public\.dose_schedules/
  );

  assert.deepEqual(values, [
    scheduleId,
    userId,
  ]);
});

test('list sorts newest occurrences first', async () => {
  const db = mockDb([]);

  await listDoseLogsForUser(
    scheduleId,
    userId,
    db
  );

  assert.match(
    db.calls[0].sql,
    /l\.scheduled_for DESC/
  );
});

test('list includes historical status and taken_at', async () => {
  const db = mockDb([]);

  await listDoseLogsForUser(
    scheduleId,
    userId,
    db
  );

  const sql = db.calls[0].sql;

  assert.match(sql, /l\.status/);
  assert.match(sql, /l\.taken_at/);
  assert.match(sql, /l\.created_at/);
  assert.match(sql, /l\.updated_at/);
});

test('repository never interpolates identifiers', async () => {
  const db = mockDb([]);

  const malicious =
    "x'); DROP TABLE public.dose_logs; --";

  await findOwnedDoseSchedule(
    malicious,
    userId,
    db
  );

  assert.equal(
    db.calls[0].sql.includes(malicious),
    false
  );

  assert.equal(
    db.calls[0].values[0],
    malicious
  );
});

test('read operations never modify tables', async () => {
  const db = mockDb([]);

  await findOwnedDoseSchedule(
    scheduleId,
    userId,
    db
  );

  await listDoseLogsForUser(
    scheduleId,
    userId,
    db
  );

  for (const call of db.calls) {
    assert.doesNotMatch(
      call.sql,
      /\b(?:INSERT|UPDATE|DELETE|TRUNCATE)\b/i
    );
  }
});
