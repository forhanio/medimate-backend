'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  updateDoseScheduleSchema,
} = require('../src/validators/dose-schedule.validator');

function accepted(data) {
  return updateDoseScheduleSchema.safeParse(data).success;
}

test('accepts dose amount update', () => {
  assert.equal(accepted({ dose_amount: 1.5 }), true);
});

test('accepts time and timezone update', () => {
  assert.equal(accepted({
    scheduled_time: '21:45',
    timezone: 'Asia/Dhaka',
  }), true);
});

test('accepts DAILY frequency with null weekdays', () => {
  assert.equal(accepted({
    frequency_type: 'DAILY',
    days_of_week: null,
  }), true);
});

test('accepts WEEKLY frequency with weekdays', () => {
  assert.equal(accepted({
    frequency_type: 'WEEKLY',
    days_of_week: [1, 3, 5],
  }), true);
});

test('rejects empty update', () => {
  assert.equal(accepted({}), false);
});

test('rejects medicine ownership reassignment', () => {
  assert.equal(accepted({
    medicine_id: '550e8400-e29b-41d4-a716-446655440000',
  }), false);
});

test('rejects direct is_active changes', () => {
  assert.equal(accepted({ is_active: false }), false);
});

test('rejects frequency without weekdays', () => {
  assert.equal(accepted({
    frequency_type: 'WEEKLY',
  }), false);
});

test('rejects weekdays without frequency', () => {
  assert.equal(accepted({
    days_of_week: [1],
  }), false);
});

test('rejects DAILY with non-null weekdays', () => {
  assert.equal(accepted({
    frequency_type: 'DAILY',
    days_of_week: [1],
  }), false);
});

test('rejects WEEKLY with null weekdays', () => {
  assert.equal(accepted({
    frequency_type: 'WEEKLY',
    days_of_week: null,
  }), false);
});

test('rejects duplicate weekdays', () => {
  assert.equal(accepted({
    frequency_type: 'WEEKLY',
    days_of_week: [1, 1],
  }), false);
});

test('rejects invalid dose amount', () => {
  assert.equal(accepted({ dose_amount: -1 }), false);
});

test('rejects invalid timezone', () => {
  assert.equal(accepted({
    timezone: 'Not/ARealTimezone',
  }), false);
});

test('rejects invalid scheduled time', () => {
  assert.equal(accepted({
    scheduled_time: '25:90',
  }), false);
});

test('rejects date range inversion', () => {
  assert.equal(accepted({
    start_date: '2026-11-21',
    end_date: '2026-11-20',
  }), false);
});

test('accepts clearing end date', () => {
  assert.equal(accepted({
    end_date: null,
  }), true);
});

test('rejects malformed calendar date', () => {
  assert.equal(accepted({
    start_date: '2026-02-30',
  }), false);
});

test('rejects unknown fields', () => {
  assert.equal(accepted({
    updated_at: '2026-11-21',
  }), false);
});
