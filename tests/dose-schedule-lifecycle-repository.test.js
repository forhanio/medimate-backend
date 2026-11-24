'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  updateDoseScheduleForUser,
  deactivateDoseScheduleForUser,
} = require('../src/repositories/dose-schedule.repository');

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

test('owner UPDATE uses parameterized SQL', async () => {
  const db = mockDb([{ id: scheduleId }]);

  const result = await updateDoseScheduleForUser(
    scheduleId,
    userId,
    { dose_amount: 2 },
    db
  );

  assert.equal(result.id, scheduleId);

  const { sql, values } = db.calls[0];

  assert.match(sql, /UPDATE public\.dose_schedules/);
  assert.match(sql, /dose_amount = \$3/);
  assert.match(sql, /p\.user_id = \$2/);
  assert.match(sql, /s\.is_active = TRUE/);
  assert.match(sql, /m\.is_active = TRUE/);

  assert.deepEqual(values, [
    scheduleId,
    userId,
    2,
  ]);
});

test('UPDATE supports allowed partial fields', async () => {
  const db = mockDb([{ id: scheduleId }]);

  await updateDoseScheduleForUser(
    scheduleId,
    userId,
    {
      scheduled_time: '20:30',
      timezone: 'Asia/Dhaka',
    },
    db
  );

  const { sql, values } = db.calls[0];

  assert.match(sql, /scheduled_time = \$3/);
  assert.match(sql, /timezone = \$4/);

  assert.deepEqual(values.slice(2), [
    '20:30',
    'Asia/Dhaka',
  ]);
});

test('UPDATE passes weekly transition atomically', async () => {
  const db = mockDb([{ id: scheduleId }]);

  await updateDoseScheduleForUser(
    scheduleId,
    userId,
    {
      frequency_type: 'WEEKLY',
      days_of_week: [1, 3, 5],
    },
    db
  );

  const { sql, values } = db.calls[0];

  assert.match(sql, /frequency_type = \$3/);
  assert.match(sql, /days_of_week = \$4/);
  assert.deepEqual(values[3], [1, 3, 5]);
});

test('UPDATE rejects frequency-only transition', async () => {
  const db = mockDb();

  await assert.rejects(
    () => updateDoseScheduleForUser(
      scheduleId,
      userId,
      { frequency_type: 'WEEKLY' },
      db
    ),
    TypeError
  );

  assert.equal(db.calls.length, 0);
});

test('UPDATE rejects forbidden ownership fields', async () => {
  const db = mockDb();

  for (const field of [
    'medicine_id',
    'user_id',
    'is_active',
    'created_at',
  ]) {
    await assert.rejects(
      () => updateDoseScheduleForUser(
        scheduleId,
        userId,
        { [field]: 'unauthorized' },
        db
      ),
      TypeError
    );
  }

  assert.equal(db.calls.length, 0);
});

test('UPDATE rejects empty changes', async () => {
  const db = mockDb();

  await assert.rejects(
    () => updateDoseScheduleForUser(
      scheduleId,
      userId,
      {},
      db
    ),
    TypeError
  );

  assert.equal(db.calls.length, 0);
});

test('UPDATE keeps user input out of SQL text', async () => {
  const db = mockDb();

  const input = "tablet'); DROP TABLE users; --";

  await updateDoseScheduleForUser(
    scheduleId,
    userId,
    { dose_unit: input },
    db
  );

  assert.equal(
    db.calls[0].sql.includes(input),
    false
  );

  assert.equal(db.calls[0].values[2], input);
});

test('UPDATE returns null when no owned active row', async () => {
  const db = mockDb([]);

  const result = await updateDoseScheduleForUser(
    scheduleId,
    userId,
    { dose_amount: 2 },
    db
  );

  assert.equal(result, null);
});

test('database constraints protect partial date updates', () => {
  // Real PostgreSQL integration will verify these constraints.
  // The query intentionally preserves existing CHECK constraints
  // instead of trusting only the request validator.
  const db = mockDb();

  return updateDoseScheduleForUser(
    scheduleId,
    userId,
    { start_date: '2026-12-31' },
    db
  ).then(() => {
    const sql = db.calls[0].sql;

    assert.match(
      sql,
      /UPDATE public\.dose_schedules/
    );

    assert.doesNotMatch(
      sql,
      /SET CONSTRAINTS ALL DEFERRED/
    );
  });
});

test('deactivate uses soft update and ownership', async () => {
  const db = mockDb([{
    id: scheduleId,
    is_active: false,
  }]);

  const result = await deactivateDoseScheduleForUser(
    scheduleId,
    userId,
    db
  );

  assert.equal(result.is_active, false);

  const { sql, values } = db.calls[0];

  assert.match(sql, /is_active = FALSE/);
  assert.match(sql, /p\.user_id = \$2/);
  assert.match(sql, /s\.is_active = TRUE/);
  assert.deepEqual(values, [scheduleId, userId]);

  assert.doesNotMatch(sql, /\bDELETE FROM\b/);
  assert.doesNotMatch(sql, /\bdose_logs\b/);
});

test('deactivate returns null for inaccessible record', async () => {
  const db = mockDb([]);

  const result = await deactivateDoseScheduleForUser(
    scheduleId,
    userId,
    db
  );

  assert.equal(result, null);
});

test('deactivate does not delete dose history', async () => {
  const db = mockDb([]);

  await deactivateDoseScheduleForUser(
    scheduleId,
    userId,
    db
  );

  const sql = db.calls[0].sql;

  assert.doesNotMatch(sql, /\bDELETE\b/);
  assert.doesNotMatch(sql, /\bTRUNCATE\b/);
  assert.doesNotMatch(sql, /\bdose_logs\b/);
});
