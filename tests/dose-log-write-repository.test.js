'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  recordDoseOutcomeForUser,
} = require('../src/repositories/dose-log-write.repository');

const SCHEDULE_ID =
  '11111111-1111-4111-8111-111111111111';

const USER_ID =
  '22222222-2222-4222-8222-222222222222';

const OCCURRENCE = '2030-01-15T02:00:00.000Z';

const schedule = {
  id: SCHEDULE_ID,
  medicine_id: '33333333-3333-4333-8333-333333333333',
  scheduled_time: '08:00:00',
  timezone: 'Asia/Dhaka',
  frequency_type: 'DAILY',
  days_of_week: null,
  start_date: '2030-01-01',
  end_date: null,
  is_active: true,
};

function createHarness({
  ownedSchedule = schedule,
  insertedRecord = {
    id: '44444444-4444-4444-8444-444444444444',
    dose_schedule_id: SCHEDULE_ID,
    scheduled_for: OCCURRENCE,
    status: 'TAKEN',
    taken_at: '2030-01-15T03:00:00.000Z',
  },
} = {}) {
  const calls = [];
  let transactions = 0;

  const client = {
    async query(sql, params) {
      calls.push({ sql, params });

      if (calls.length === 1) {
        return {
          rows: ownedSchedule ? [ownedSchedule] : [],
        };
      }

      if (calls.length === 2) {
        return {
          rows: insertedRecord ? [insertedRecord] : [],
        };
      }

      throw new Error('Unexpected database query');
    },
  };

  return {
    calls,
    get transactions() {
      return transactions;
    },
    transaction: async (callback) => {
      transactions += 1;
      return callback(client);
    },
  };
}

function record(harness, occurrence = OCCURRENCE, status = 'TAKEN') {
  return recordDoseOutcomeForUser(
    SCHEDULE_ID,
    USER_ID,
    occurrence,
    status,
    { transaction: harness.transaction }
  );
}

test('creates a valid owned dose outcome', async () => {
  const harness = createHarness();
  const result = await record(harness);

  assert.equal(result.kind, 'CREATED');
  assert.equal(result.data.status, 'TAKEN');
  assert.equal(harness.transactions, 1);
  assert.equal(harness.calls.length, 2);
});

test('does not insert for an unowned schedule', async () => {
  const harness = createHarness({
    ownedSchedule: null,
  });

  const result = await record(harness);

  assert.equal(result.kind, 'NOT_FOUND');
  assert.equal(harness.calls.length, 1);
});

test('rejects inactive schedules', async () => {
  const harness = createHarness({
    ownedSchedule: {
      ...schedule,
      is_active: false,
    },
  });

  const result = await record(harness);

  assert.equal(result.kind, 'INVALID_OCCURRENCE');
  assert.equal(harness.calls.length, 1);
});

test('rejects invalid scheduled occurrences', async () => {
  const harness = createHarness();

  const result = await record(
    harness,
    '2030-01-15T05:00:00.000Z'
  );

  assert.equal(result.kind, 'INVALID_OCCURRENCE');
  assert.equal(harness.calls.length, 1);
});

test('handles duplicate occurrence without update', async () => {
  const harness = createHarness({
    insertedRecord: null,
  });

  const result = await record(harness);

  assert.equal(result.kind, 'DUPLICATE');
  assert.equal(harness.calls.length, 2);

  const sql = harness.calls[1].sql;

  assert.match(sql, /ON CONFLICT/i);
  assert.match(sql, /DO NOTHING/i);
  assert.doesNotMatch(sql, /\bDO UPDATE\b/i);
});

test('uses a row lock before inserting', async () => {
  const harness = createHarness();

  await record(harness);

  assert.match(
    harness.calls[0].sql,
    /FOR UPDATE OF s/i
  );

  assert.match(
    harness.calls[0].sql,
    /p\.user_id\s*=\s*\$2/i
  );
});

test('rechecks ownership in INSERT', async () => {
  const harness = createHarness();

  await record(harness);

  assert.match(
    harness.calls[1].sql,
    /p\.user_id\s*=\s*\$2/i
  );

  assert.match(
    harness.calls[1].sql,
    /s\.is_active\s*=\s*TRUE/i
  );
});

test('uses server time for TAKEN', async () => {
  const harness = createHarness();

  await record(harness);

  assert.match(
    harness.calls[1].sql,
    /THEN NOW\(\)/i
  );

  assert.deepEqual(
    harness.calls[1].params,
    [SCHEDULE_ID, USER_ID, OCCURRENCE, 'TAKEN']
  );
});

test('accepts MISSED and SKIPPED outcomes', async () => {
  for (const status of ['MISSED', 'SKIPPED']) {
    const harness = createHarness({
      insertedRecord: {
        status,
      },
    });

    const result = await record(
      harness,
      OCCURRENCE,
      status
    );

    assert.equal(result.kind, 'CREATED');
    assert.equal(harness.calls[1].params[3], status);
  }
});

test('rejects PENDING before transaction', async () => {
  const harness = createHarness();

  await assert.rejects(
    record(harness, OCCURRENCE, 'PENDING'),
    TypeError
  );

  assert.equal(harness.transactions, 0);
});

test('does not interpolate user identifiers', async () => {
  const harness = createHarness();

  await record(harness);

  for (const call of harness.calls) {
    assert.doesNotMatch(call.sql, new RegExp(USER_ID));
    assert.doesNotMatch(call.sql, new RegExp(SCHEDULE_ID));
  }
});

test('does not update or delete dose logs', async () => {
  const harness = createHarness();

  await record(harness);

  const insertSql = harness.calls[1].sql;

  assert.match(insertSql, /^\s*INSERT INTO/i);
  assert.doesNotMatch(
    insertSql,
    /\bUPDATE\s+public\.dose_logs\b/i
  );
  assert.doesNotMatch(
    insertSql,
    /\bDELETE\s+FROM\b/i
  );
});

test('propagates database failure', async () => {
  const failure = new Error('Simulated DB failure');

  const transaction = async (callback) => callback({
    async query() {
      throw failure;
    },
  });

  await assert.rejects(
    recordDoseOutcomeForUser(
      SCHEDULE_ID,
      USER_ID,
      OCCURRENCE,
      'TAKEN',
      { transaction }
    ),
    (error) => error === failure
  );
});
