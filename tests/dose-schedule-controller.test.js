'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createDoseScheduleController,
} = require('../src/controllers/dose-schedule.controller');

const userId = '550e8400-e29b-41d4-a716-446655440001';
const medicineId = '550e8400-e29b-41d4-a716-446655440002';
const scheduleId = '550e8400-e29b-41d4-a716-446655440003';

function validBody() {
  return {
    medicine_id: medicineId,
    dose_amount: 1,
    dose_unit: 'tablet',
    scheduled_time: '08:30',
    timezone: 'Asia/Dhaka',
    frequency_type: 'DAILY',
    start_date: '2026-11-21',
  };
}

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
  medicine = { id: medicineId, is_active: true },
  schedule = { id: scheduleId },
  records = [{ id: scheduleId }],
} = {}) {
  const calls = [];

  const controller = createDoseScheduleController({
    findUser: async (uid) => {
      calls.push(['user', uid]);
      return user;
    },
    medicines: {
      findMedicineByIdForUser: async (id, owner) => {
        calls.push(['medicine', id, owner]);
        return medicine;
      },
    },
    schedules: {
      createDoseScheduleForUser: async (id, owner, data) => {
        calls.push(['create', id, owner, data]);
        return schedule;
      },
      listDoseSchedulesForMedicine: async (id, owner) => {
        calls.push(['list', id, owner]);
        return records;
      },
      findDoseScheduleByIdForUser: async (id, owner) => {
        calls.push(['get', id, owner]);
        return schedule;
      },
    },
  });

  return { controller, calls };
}

function request(fields = {}) {
  return {
    auth: { uid: 'firebase-qa-user' },
    body: validBody(),
    query: { medicine_id: medicineId },
    params: { id: scheduleId },
    ...fields,
  };
}

test('create returns 201 for owned medicine', async () => {
  const { controller, calls } = setup();
  const res = response();

  await controller.create(request(), res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.id, scheduleId);
  assert.ok(calls.some(c =>
    c[0] === 'create' &&
    c[1] === medicineId &&
    c[2] === userId
  ));
});

test('create rejects invalid payload before database calls', async () => {
  const { controller, calls } = setup();
  const res = response();

  await controller.create(request({
    body: { ...validBody(), dose_amount: -1 },
  }), res);

  assert.equal(res.statusCode, 422);
  assert.equal(calls.length, 0);
});

test('create rejects unknown fields', async () => {
  const { controller, calls } = setup();
  const res = response();

  await controller.create(request({
    body: { ...validBody(), user_id: userId },
  }), res);

  assert.equal(res.statusCode, 422);
  assert.equal(calls.length, 0);
});

test('create refuses inaccessible medicine', async () => {
  const { controller, calls } = setup({ medicine: null });
  const res = response();

  await controller.create(request(), res);

  assert.equal(res.statusCode, 404);
  assert.equal(calls.some(c => c[0] === 'create'), false);
});

test('create refuses inactive medicine', async () => {
  const { controller, calls } = setup({
    medicine: { id: medicineId, is_active: false },
  });
  const res = response();

  await controller.create(request(), res);

  assert.equal(res.statusCode, 404);
  assert.equal(calls.some(c => c[0] === 'create'), false);
});

test('list returns owned medicine schedules', async () => {
  const { controller, calls } = setup();
  const res = response();

  await controller.list(request(), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.length, 1);
  assert.ok(calls.some(c =>
    c[0] === 'list' && c[2] === userId
  ));
});

test('list refuses inaccessible medicine', async () => {
  const { controller, calls } = setup({ medicine: null });
  const res = response();

  await controller.list(request(), res);

  assert.equal(res.statusCode, 404);
  assert.equal(calls.some(c => c[0] === 'list'), false);
});

test('list rejects invalid query', async () => {
  const { controller, calls } = setup();
  const res = response();

  await controller.list(request({
    query: { medicine_id: 'invalid' },
  }), res);

  assert.equal(res.statusCode, 400);
  assert.equal(calls.length, 0);
});

test('getById returns owned schedule', async () => {
  const { controller, calls } = setup();
  const res = response();

  await controller.getById(request(), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.id, scheduleId);
  assert.ok(calls.some(c =>
    c[0] === 'get' && c[2] === userId
  ));
});

test('getById hides inaccessible schedule', async () => {
  const { controller } = setup({ schedule: null });
  const res = response();

  await controller.getById(request(), res);

  assert.equal(res.statusCode, 404);
});

test('getById rejects invalid identifier', async () => {
  const { controller, calls } = setup();
  const res = response();

  await controller.getById(request({
    params: { id: 'invalid' },
  }), res);

  assert.equal(res.statusCode, 400);
  assert.equal(calls.length, 0);
});

test('requires synchronized database user', async () => {
  const { controller } = setup({ user: null });
  const res = response();

  await controller.list(request(), res);

  assert.equal(res.statusCode, 409);
});

test('rejects request with missing auth context', async () => {
  const { controller } = setup();
  const res = response();

  await controller.list(request({ auth: undefined }), res);

  assert.equal(res.statusCode, 401);
});

test('database failures do not disclose SQL details', async () => {
  const controller = createDoseScheduleController({
    findUser: async () => {
      throw new Error('PRIVATE DATABASE CONNECTION STRING');
    },
  });

  const res = response();
  await controller.getById(request(), res);

  assert.equal(res.statusCode, 503);
  assert.equal(
    JSON.stringify(res.body).includes('PRIVATE DATABASE'),
    false
  );
});
