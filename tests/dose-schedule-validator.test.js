'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  doseScheduleIdSchema,
  createDoseScheduleSchema,
  listDoseSchedulesQuerySchema,
} = require('../src/validators/dose-schedule.validator');

const medicineId = '550e8400-e29b-41d4-a716-446655440000';

function validDaily() {
  return {
    medicine_id: medicineId,
    dose_amount: 1.5,
    dose_unit: 'tablet',
    scheduled_time: '08:30',
    timezone: 'Asia/Dhaka',
    frequency_type: 'DAILY',
    start_date: '2026-11-21',
    end_date: null,
  };
}

function accepted(input) {
  return createDoseScheduleSchema.safeParse(input).success;
}

test('accepts valid daily schedule', () => {
  assert.equal(accepted(validDaily()), true);
});

test('accepts valid weekly schedule', () => {
  assert.equal(accepted({
    ...validDaily(),
    frequency_type: 'WEEKLY',
    days_of_week: [1, 3, 5],
  }), true);
});

test('validates UUID identifiers', () => {
  assert.equal(
    doseScheduleIdSchema.safeParse(medicineId).success,
    true
  );

  assert.equal(
    accepted({
      ...validDaily(),
      medicine_id: 'invalid',
    }),
    false
  );
});

test('rejects zero and negative amounts', () => {
  for (const dose_amount of [0, -1]) {
    assert.equal(
      accepted({ ...validDaily(), dose_amount }),
      false
    );
  }
});

test('rejects excessive numeric precision', () => {
  assert.equal(
    accepted({
      ...validDaily(),
      dose_amount: 1.2345,
    }),
    false
  );
});

test('rejects amount exceeding database precision', () => {
  assert.equal(
    accepted({
      ...validDaily(),
      dose_amount: 1000000000,
    }),
    false
  );
});

test('rejects blank dose unit', () => {
  assert.equal(
    accepted({
      ...validDaily(),
      dose_unit: '   ',
    }),
    false
  );
});

test('rejects invalid time values', () => {
  for (const scheduled_time of ['25:00', '08:70', '8:30']) {
    assert.equal(
      accepted({ ...validDaily(), scheduled_time }),
      false
    );
  }
});

test('rejects invalid timezone', () => {
  assert.equal(
    accepted({
      ...validDaily(),
      timezone: 'Invalid/Timezone',
    }),
    false
  );
});

test('rejects weekdays on daily schedules', () => {
  assert.equal(
    accepted({
      ...validDaily(),
      days_of_week: [1],
    }),
    false
  );
});

test('requires weekdays on weekly schedules', () => {
  assert.equal(
    accepted({
      ...validDaily(),
      frequency_type: 'WEEKLY',
    }),
    false
  );
});

test('rejects duplicate and out-of-range weekdays', () => {
  for (const days_of_week of [[1, 1], [0], [8]]) {
    assert.equal(
      accepted({
        ...validDaily(),
        frequency_type: 'WEEKLY',
        days_of_week,
      }),
      false
    );
  }
});

test('rejects invalid calendar dates', () => {
  assert.equal(
    accepted({
      ...validDaily(),
      start_date: '2026-02-30',
    }),
    false
  );
});

test('rejects end date before start date', () => {
  assert.equal(
    accepted({
      ...validDaily(),
      end_date: '2026-11-20',
    }),
    false
  );
});

test('accepts valid end date', () => {
  assert.equal(
    accepted({
      ...validDaily(),
      end_date: '2026-12-31',
    }),
    true
  );
});

test('rejects unknown request fields', () => {
  assert.equal(
    accepted({
      ...validDaily(),
      user_id: medicineId,
    }),
    false
  );
});

test('validates medicine list query', () => {
  assert.equal(
    listDoseSchedulesQuerySchema.safeParse({
      medicine_id: medicineId,
    }).success,
    true
  );

  assert.equal(
    listDoseSchedulesQuerySchema.safeParse({
      medicine_id: 'invalid',
    }).success,
    false
  );
});
