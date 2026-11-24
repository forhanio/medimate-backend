'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createDoseScheduleForUser,
  listDoseSchedulesForMedicine,
  findDoseScheduleByIdForUser,
} = require('../src/repositories/dose-schedule.repository');

const medicineId =
  '550e8400-e29b-41d4-a716-446655440000';

const userId =
  '550e8400-e29b-41d4-a716-446655440001';

const scheduleId =
  '550e8400-e29b-41d4-a716-446655440002';

function mockDb(rows) {
  const calls = [];

  return {
    calls,
    async query(sql, values) {
      calls.push({ sql, values });
      return { rows };
    },
  };
}

function validSchedule() {
  return {
    dose_amount: 1.5,
    dose_unit: 'tablet',
    scheduled_time: '08:30',
    timezone: 'Asia/Dhaka',
    frequency_type: 'DAILY',
    start_date: '2026-11-21',
    end_date: null,
  };
}

test('create uses owned medicine and active check', async () => {
  const db = mockDb([{ id: scheduleId }]);

  const result = await createDoseScheduleForUser(
    medicineId,
    userId,
    validSchedule(),
    db
  );

  assert.equal(result.id, scheduleId);
  assert.equal(db.calls.length, 1);

  const { sql, values } = db.calls[0];

  assert.match(sql, /INSERT INTO public\.dose_schedules/);
  assert.match(sql, /JOIN public\.patient_profiles/);
  assert.match(sql, /p\.user_id = \$2/);
  assert.match(sql, /m\.is_active = TRUE/);

  assert.equal(values[0], medicineId);
  assert.equal(values[1], userId);
  assert.equal(values[2], 1.5);
  assert.equal(values.length, 10);
});

test('create passes weekly weekdays safely', async () => {
  const db = mockDb([{ id: scheduleId }]);

  await createDoseScheduleForUser(
    medicineId,
    userId,
    {
      ...validSchedule(),
      frequency_type: 'WEEKLY',
      days_of_week: [1, 3, 5],
    },
    db
  );

  assert.deepEqual(
    db.calls[0].values[7],
    [1, 3, 5]
  );
});

test('create returns null if no owned row', async () => {
  const db = mockDb([]);

  const result = await createDoseScheduleForUser(
    medicineId,
    userId,
    validSchedule(),
    db
  );

  assert.equal(result, null);
});

test('create does not interpolate user data', async () => {
  const db = mockDb([]);

  const maliciousUnit = "tablet'); DROP TABLE users; --";

  await createDoseScheduleForUser(
    medicineId,
    userId,
    {
      ...validSchedule(),
      dose_unit: maliciousUnit,
    },
    db
  );

  const { sql, values } = db.calls[0];

  assert.equal(sql.includes(maliciousUnit), false);
  assert.equal(values[3], maliciousUnit);
});

test('list restricts results by patient owner', async () => {
  const rows = [{ id: scheduleId }];
  const db = mockDb(rows);

  const result = await listDoseSchedulesForMedicine(
    medicineId,
    userId,
    db
  );

  assert.deepEqual(result, rows);

  const { sql, values } = db.calls[0];

  assert.match(sql, /JOIN public\.patient_profiles/);
  assert.match(sql, /p\.user_id = \$2/);
  assert.deepEqual(values, [medicineId, userId]);
});

test('list returns empty result for inaccessible medicine', async () => {
  const db = mockDb([]);

  const result = await listDoseSchedulesForMedicine(
    medicineId,
    userId,
    db
  );

  assert.deepEqual(result, []);
});

test('find reads only an owned schedule', async () => {
  const db = mockDb([{ id: scheduleId }]);

  const result = await findDoseScheduleByIdForUser(
    scheduleId,
    userId,
    db
  );

  assert.equal(result.id, scheduleId);

  const { sql, values } = db.calls[0];

  assert.match(sql, /s\.id = \$1/);
  assert.match(sql, /p\.user_id = \$2/);
  assert.deepEqual(values, [scheduleId, userId]);
});

test('find returns null for inaccessible schedule', async () => {
  const db = mockDb([]);

  const result = await findDoseScheduleByIdForUser(
    scheduleId,
    userId,
    db
  );

  assert.equal(result, null);
});

test('SQL queries use parameter arrays', async () => {
  const db = mockDb([]);

  await createDoseScheduleForUser(
    medicineId,
    userId,
    validSchedule(),
    db
  );

  await listDoseSchedulesForMedicine(
    medicineId,
    userId,
    db
  );

  await findDoseScheduleByIdForUser(
    scheduleId,
    userId,
    db
  );

  assert.equal(db.calls.length, 3);

  for (const call of db.calls) {
    assert.equal(typeof call.sql, 'string');
    assert.equal(Array.isArray(call.values), true);
    assert.ok(call.values.length >= 2);
  }
});
