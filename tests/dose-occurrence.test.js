'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  isValidDoseOccurrence,
} = require('../src/services/dose-occurrence.service');

function schedule(overrides = {}) {
  return {
    is_active: true,
    scheduled_time: '08:30:00',
    timezone: 'Asia/Dhaka',
    frequency_type: 'DAILY',
    days_of_week: null,
    start_date: '2026-11-01',
    end_date: '2026-12-31',
    ...overrides,
  };
}

const monday = '2026-11-23T02:30:00.000Z';

test('accepts correct Dhaka daily occurrence', () => {
  assert.equal(
    isValidDoseOccurrence(schedule(), monday),
    true
  );
});

test('rejects incorrect local scheduled time', () => {
  assert.equal(
    isValidDoseOccurrence(
      schedule(),
      '2026-11-23T03:30:00.000Z'
    ),
    false
  );
});

test('rejects inactive schedule', () => {
  assert.equal(
    isValidDoseOccurrence(
      schedule({ is_active: false }),
      monday
    ),
    false
  );
});

test('rejects occurrence before start date', () => {
  assert.equal(
    isValidDoseOccurrence(
      schedule({ start_date: '2026-11-24' }),
      monday
    ),
    false
  );
});

test('rejects occurrence after end date', () => {
  assert.equal(
    isValidDoseOccurrence(
      schedule({ end_date: '2026-11-22' }),
      monday
    ),
    false
  );
});

test('accepts occurrence on start date', () => {
  assert.equal(
    isValidDoseOccurrence(
      schedule({ start_date: '2026-11-23' }),
      monday
    ),
    true
  );
});

test('accepts occurrence on end date', () => {
  assert.equal(
    isValidDoseOccurrence(
      schedule({ end_date: '2026-11-23' }),
      monday
    ),
    true
  );
});

test('accepts valid weekly Monday', () => {
  assert.equal(
    isValidDoseOccurrence(
      schedule({
        frequency_type: 'WEEKLY',
        days_of_week: [1, 3, 5],
      }),
      monday
    ),
    true
  );
});

test('rejects unselected weekly weekday', () => {
  assert.equal(
    isValidDoseOccurrence(
      schedule({
        frequency_type: 'WEEKLY',
        days_of_week: [2, 4, 6],
      }),
      monday
    ),
    false
  );
});

test('rejects missing weekly weekdays', () => {
  assert.equal(
    isValidDoseOccurrence(
      schedule({
        frequency_type: 'WEEKLY',
        days_of_week: null,
      }),
      monday
    ),
    false
  );
});

test('rejects invalid timezone', () => {
  assert.equal(
    isValidDoseOccurrence(
      schedule({ timezone: 'Invalid/Zone' }),
      monday
    ),
    false
  );
});

test('rejects invalid occurrence format', () => {
  assert.equal(
    isValidDoseOccurrence(
      schedule(),
      '2026-11-23T02:30:00Z'
    ),
    false
  );
});

test('rejects occurrence with extra milliseconds', () => {
  assert.equal(
    isValidDoseOccurrence(
      schedule(),
      '2026-11-23T02:30:00.500Z'
    ),
    false
  );
});

test('rejects malformed schedule date', () => {
  assert.equal(
    isValidDoseOccurrence(
      schedule({
        start_date: '2026-02-30',
      }),
      monday
    ),
    false
  );
});

test('accepts normal New York local occurrence', () => {
  const ny = schedule({
    timezone: 'America/New_York',
    scheduled_time: '09:00:00',
    start_date: '2026-03-01',
    end_date: '2026-03-31',
  });

  assert.equal(
    isValidDoseOccurrence(
      ny,
      '2026-03-09T13:00:00.000Z'
    ),
    true
  );
});

test('rejects nonexistent DST spring local time', () => {
  const ny = schedule({
    timezone: 'America/New_York',
    scheduled_time: '02:30:00',
    start_date: '2026-03-01',
    end_date: '2026-03-31',
  });

  assert.equal(
    isValidDoseOccurrence(
      ny,
      '2026-03-08T07:30:00.000Z'
    ),
    false
  );
});

test('rejects ambiguous DST fall-back occurrence', () => {
  const ny = schedule({
    timezone: 'America/New_York',
    scheduled_time: '01:30:00',
    start_date: '2026-11-01',
    end_date: '2026-11-30',
  });

  assert.equal(
    isValidDoseOccurrence(
      ny,
      '2026-11-01T05:30:00.000Z'
    ),
    false
  );

  assert.equal(
    isValidDoseOccurrence(
      ny,
      '2026-11-01T06:30:00.000Z'
    ),
    false
  );
});

test('rejects Date objects for schedule dates', () => {
  // Repository must SELECT start_date::text and
  // end_date::text before invoking this service.
  assert.equal(
    isValidDoseOccurrence(
      schedule({
        start_date: new Date(
          '2026-11-01T00:00:00.000Z'
        ),
      }),
      monday
    ),
    false
  );
});
