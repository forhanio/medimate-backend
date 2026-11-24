'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createDoseScheduleController,
} = require('../src/controllers/dose-schedule.controller');

const userId =
  '550e8400-e29b-41d4-a716-446655440001';

const scheduleId =
  '550e8400-e29b-41d4-a716-446655440002';

function response() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function setup({
  user = { id: userId },
  updated = { id: scheduleId, dose_amount: '2' },
  deactivated = { id: scheduleId, is_active: false },
} = {}) {
  const calls = [];

  const controller = createDoseScheduleController({
    findUser: async (uid) => {
      calls.push(['findUser', uid]);
      return user;
    },
    schedules: {
      async updateDoseScheduleForUser(id, owner, data) {
        calls.push(['update', id, owner, data]);
        return updated;
      },
      async deactivateDoseScheduleForUser(id, owner) {
        calls.push(['deactivate', id, owner]);
        return deactivated;
      },
    },
  });

  return { controller, calls };
}

function request(overrides = {}) {
  return {
    auth: { uid: 'firebase-qa-user' },
    params: { id: scheduleId },
    body: { dose_amount: 2 },
    ...overrides,
  };
}

test('owner can update schedule', async () => {
  const { controller, calls } = setup();
  const res = response();

  await controller.update(request(), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);

  assert.deepEqual(
    calls.find(c => c[0] === 'update'),
    [
      'update',
      scheduleId,
      userId,
      { dose_amount: 2 },
    ]
  );
});

test('invalid update identifier returns 400', async () => {
  const { controller, calls } = setup();
  const res = response();

  await controller.update(request({
    params: { id: 'invalid' },
  }), res);

  assert.equal(res.statusCode, 400);
  assert.equal(calls.length, 0);
});

test('invalid update payload returns 422', async () => {
  const { controller, calls } = setup();
  const res = response();

  await controller.update(request({
    body: { dose_amount: -5 },
  }), res);

  assert.equal(res.statusCode, 422);
  assert.equal(calls.length, 0);
});

test('ownership reassignment is rejected', async () => {
  const { controller, calls } = setup();
  const res = response();

  await controller.update(request({
    body: { user_id: userId },
  }), res);

  assert.equal(res.statusCode, 422);
  assert.equal(calls.length, 0);
});

test('frequency-only update is rejected', async () => {
  const { controller, calls } = setup();
  const res = response();

  await controller.update(request({
    body: { frequency_type: 'WEEKLY' },
  }), res);

  assert.equal(res.statusCode, 422);
  assert.equal(calls.length, 0);
});

test('valid weekly transition reaches repository', async () => {
  const { controller, calls } = setup();
  const res = response();

  const data = {
    frequency_type: 'WEEKLY',
    days_of_week: [1, 3, 5],
  };

  await controller.update(request({ body: data }), res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(
    calls.find(c => c[0] === 'update')[3],
    data
  );
});

test('inaccessible update returns 404', async () => {
  const { controller } = setup({ updated: null });
  const res = response();

  await controller.update(request(), res);

  assert.equal(res.statusCode, 404);
});

test('missing authentication returns 401', async () => {
  const { controller, calls } = setup();
  const res = response();

  await controller.update(
    request({ auth: undefined }),
    res
  );

  assert.equal(res.statusCode, 401);
  assert.equal(calls.length, 0);
});

test('owner can deactivate schedule', async () => {
  const { controller, calls } = setup();
  const res = response();

  await controller.deactivate(request(), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.is_active, false);

  assert.deepEqual(
    calls.find(c => c[0] === 'deactivate'),
    ['deactivate', scheduleId, userId]
  );
});

test('invalid deactivate ID returns 400', async () => {
  const { controller, calls } = setup();
  const res = response();

  await controller.deactivate(request({
    params: { id: 'invalid' },
  }), res);

  assert.equal(res.statusCode, 400);
  assert.equal(calls.length, 0);
});

test('inaccessible deactivate returns 404', async () => {
  const { controller } = setup({
    deactivated: null,
  });
  const res = response();

  await controller.deactivate(request(), res);

  assert.equal(res.statusCode, 404);
});

test('database constraint errors are sanitized', async () => {
  const controller = createDoseScheduleController({
    findUser: async () => ({ id: userId }),
    schedules: {
      async updateDoseScheduleForUser() {
        const error = new Error(
          'PRIVATE DATABASE CONSTRAINT DETAILS'
        );
        error.code = '23514';
        throw error;
      },
    },
  });

  const res = response();
  await controller.update(request(), res);

  assert.equal(res.statusCode, 422);
  assert.equal(
    JSON.stringify(res.body).includes('PRIVATE'),
    false
  );
});

test('database failures return safe 503', async () => {
  const controller = createDoseScheduleController({
    findUser: async () => ({ id: userId }),
    schedules: {
      async deactivateDoseScheduleForUser() {
        throw new Error('PRIVATE DATABASE SECRET');
      },
    },
  });

  const res = response();
  await controller.deactivate(request(), res);

  assert.equal(res.statusCode, 503);
  assert.equal(
    JSON.stringify(res.body).includes('PRIVATE'),
    false
  );
});
