'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  doseLogIdSchema,
  utcOccurrenceSchema,
  recordDoseOutcomeSchema,
  listDoseLogsQuerySchema,
} = require('../src/validators/dose-log.validator');

const scheduleId =
  '550e8400-e29b-41d4-a716-446655440001';

const occurrence = '2026-11-23T02:30:00.000Z';

function accepted(data) {
  return recordDoseOutcomeSchema.safeParse(data).success;
}

test('accepts valid TAKEN outcome', () => {
  assert.equal(
    accepted({
      scheduled_for: occurrence,
      status: 'TAKEN',
    }),
    true
  );
});

test('accepts valid MISSED outcome', () => {
  assert.equal(
    accepted({
      scheduled_for: occurrence,
      status: 'MISSED',
    }),
    true
  );
});

test('accepts valid SKIPPED outcome', () => {
  assert.equal(
    accepted({
      scheduled_for: occurrence,
      status: 'SKIPPED',
    }),
    true
  );
});

test('rejects client-created PENDING outcome', () => {
  assert.equal(
    accepted({
      scheduled_for: occurrence,
      status: 'PENDING',
    }),
    false
  );
});

test('rejects invalid status', () => {
  assert.equal(
    accepted({
      scheduled_for: occurrence,
      status: 'COMPLETE',
    }),
    false
  );
});

test('requires scheduled occurrence', () => {
  assert.equal(
    accepted({
      status: 'TAKEN',
    }),
    false
  );
});

test('requires outcome status', () => {
  assert.equal(
    accepted({
      scheduled_for: occurrence,
    }),
    false
  );
});

test('rejects empty request', () => {
  assert.equal(accepted({}), false);
});

test('rejects timezone-less timestamp', () => {
  assert.equal(
    accepted({
      scheduled_for: '2026-11-23T08:30:00.000',
      status: 'TAKEN',
    }),
    false
  );
});

test('rejects offset timestamp at API boundary', () => {
  assert.equal(
    accepted({
      scheduled_for: '2026-11-23T08:30:00.000+06:00',
      status: 'TAKEN',
    }),
    false
  );
});

test('rejects missing milliseconds', () => {
  assert.equal(
    accepted({
      scheduled_for: '2026-11-23T02:30:00Z',
      status: 'TAKEN',
    }),
    false
  );
});

test('rejects invalid calendar dates', () => {
  assert.equal(
    accepted({
      scheduled_for: '2026-02-30T02:30:00.000Z',
      status: 'TAKEN',
    }),
    false
  );
});

test('rejects invalid UTC clock time', () => {
  assert.equal(
    accepted({
      scheduled_for: '2026-11-23T25:90:00.000Z',
      status: 'TAKEN',
    }),
    false
  );
});

test('rejects invalid numeric timestamp', () => {
  assert.equal(
    utcOccurrenceSchema.safeParse(
      1795401000000
    ).success,
    false
  );
});

test('rejects client-supplied taken_at', () => {
  assert.equal(
    accepted({
      scheduled_for: occurrence,
      status: 'TAKEN',
      taken_at: occurrence,
    }),
    false
  );
});

test('rejects client-supplied owner ID', () => {
  assert.equal(
    accepted({
      scheduled_for: occurrence,
      status: 'TAKEN',
      user_id: scheduleId,
    }),
    false
  );
});

test('rejects client-supplied medicine ID', () => {
  assert.equal(
    accepted({
      scheduled_for: occurrence,
      status: 'TAKEN',
      medicine_id: scheduleId,
    }),
    false
  );
});

test('rejects client-supplied dose log ID', () => {
  assert.equal(
    accepted({
      scheduled_for: occurrence,
      status: 'TAKEN',
      id: scheduleId,
    }),
    false
  );
});

test('rejects client-supplied schedule ID in body', () => {
  assert.equal(
    accepted({
      scheduled_for: occurrence,
      status: 'TAKEN',
      dose_schedule_id: scheduleId,
    }),
    false
  );
});

test('validates schedule UUID', () => {
  assert.equal(
    doseLogIdSchema.safeParse(scheduleId).success,
    true
  );

  assert.equal(
    doseLogIdSchema.safeParse('invalid').success,
    false
  );
});

test('accepts valid list query', () => {
  assert.equal(
    listDoseLogsQuerySchema.safeParse({
      dose_schedule_id: scheduleId,
    }).success,
    true
  );
});

test('rejects invalid list query', () => {
  assert.equal(
    listDoseLogsQuerySchema.safeParse({
      dose_schedule_id: 'invalid',
    }).success,
    false
  );
});

test('rejects unknown list query fields', () => {
  assert.equal(
    listDoseLogsQuerySchema.safeParse({
      dose_schedule_id: scheduleId,
      user_id: scheduleId,
    }).success,
    false
  );
});
