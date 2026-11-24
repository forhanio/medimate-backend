'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const {
  createDoseScheduleRouter,
} = require('../src/routes/dose-schedule.routes');

const medicineA =
  '550e8400-e29b-41d4-a716-446655440010';

const medicineB =
  '550e8400-e29b-41d4-a716-446655440011';

const scheduleA =
  '550e8400-e29b-41d4-a716-446655440012';

const scheduleB =
  '550e8400-e29b-41d4-a716-446655440013';

const owners = new Map([
  [medicineA, 'user-a'],
  [medicineB, 'user-b'],
]);

const scheduleOwners = new Map([
  [scheduleA, 'user-a'],
  [scheduleB, 'user-b'],
]);

function makeApp() {
  const app = express();

  app.use(express.json({ limit: '16kb' }));

  // TEST-ONLY authentication stub.
  // Production Firebase middleware is not modified.
  const fakeAuth = (req, res, next) => {
    const uid = req.get('x-qa-user');

    if (!['user-a', 'user-b'].includes(uid)) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
    }

    req.auth = { uid };
    next();
  };

  const medicines = {
    async findMedicineByIdForUser(id, userId) {
      if (owners.get(id) !== userId) {
        return null;
      }

      return { id, is_active: true };
    },
  };

  const schedules = {
    async createDoseScheduleForUser(id, userId) {
      if (owners.get(id) !== userId) {
        return null;
      }

      return {
        id: userId === 'user-a'
          ? scheduleA
          : scheduleB,
        medicine_id: id,
      };
    },

    async listDoseSchedulesForMedicine(id, userId) {
      if (owners.get(id) !== userId) {
        return [];
      }

      return [{
        id: userId === 'user-a'
          ? scheduleA
          : scheduleB,
        medicine_id: id,
      }];
    },

    async findDoseScheduleByIdForUser(id, userId) {
      if (scheduleOwners.get(id) !== userId) {
        return null;
      }

      return { id };
    },
  };

  const findUser = async (firebaseUid) => {
    if (!['user-a', 'user-b'].includes(firebaseUid)) {
      return null;
    }

    return { id: firebaseUid };
  };

  app.use(
    '/api/dose-schedules',
    createDoseScheduleRouter({
      authMiddleware: fakeAuth,
      findUser,
      medicines,
      schedules,
    })
  );

  return app;
}

function validBody(medicine_id = medicineA) {
  return {
    medicine_id,
    dose_amount: 1,
    dose_unit: 'tablet',
    scheduled_time: '08:30',
    timezone: 'Asia/Dhaka',
    frequency_type: 'DAILY',
    start_date: '2026-11-21',
  };
}

test('dose scheduling HTTP security', async (t) => {
  const server = makeApp().listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    if (server.listening) return resolve();

    server.once('listening', resolve);
    server.once('error', reject);
  });

  t.after(async () => {
    server.closeIdleConnections?.();

    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  });

  const address = server.address();
  const baseUrl =
    `http://127.0.0.1:${address.port}/api/dose-schedules`;

  async function request(
    path = '',
    { method = 'GET', user, body } = {}
  ) {
    const headers = {};

    if (user) {
      headers['x-qa-user'] = user;
    }

    if (body !== undefined) {
      headers['content-type'] = 'application/json';
    }

    const response = await fetch(baseUrl + path, {
      method,
      headers,
      body: body === undefined
        ? undefined
        : JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });

    return {
      status: response.status,
      body: await response.json(),
    };
  }

  await t.test(
    'rejects requests without authentication',
    async () => {
      const result = await request(
        `?medicine_id=${medicineA}`
      );

      assert.equal(result.status, 401);
    }
  );

  await t.test(
    'owner can create schedule',
    async () => {
      const result = await request('', {
        method: 'POST',
        user: 'user-a',
        body: validBody(),
      });

      assert.equal(result.status, 201);
      assert.equal(result.body.success, true);
      assert.equal(result.body.data.id, scheduleA);
    }
  );

  await t.test(
    'invalid dose payload is rejected',
    async () => {
      const result = await request('', {
        method: 'POST',
        user: 'user-a',
        body: {
          ...validBody(),
          dose_amount: -1,
        },
      });

      assert.equal(result.status, 422);
    }
  );

  await t.test(
    'unknown ownership field is rejected',
    async () => {
      const result = await request('', {
        method: 'POST',
        user: 'user-a',
        body: {
          ...validBody(),
          user_id: 'user-b',
        },
      });

      assert.equal(result.status, 422);
    }
  );

  await t.test(
    'non-owner cannot create schedule',
    async () => {
      const result = await request('', {
        method: 'POST',
        user: 'user-b',
        body: validBody(medicineA),
      });

      assert.equal(result.status, 404);
    }
  );

  await t.test(
    'owner can list schedules',
    async () => {
      const result = await request(
        `?medicine_id=${medicineA}`,
        { user: 'user-a' }
      );

      assert.equal(result.status, 200);
      assert.equal(result.body.data.length, 1);
    }
  );

  await t.test(
    'non-owner cannot list schedules',
    async () => {
      const result = await request(
        `?medicine_id=${medicineA}`,
        { user: 'user-b' }
      );

      assert.equal(result.status, 404);
    }
  );

  await t.test(
    'owner can read schedule details',
    async () => {
      const result = await request(
        `/${scheduleA}`,
        { user: 'user-a' }
      );

      assert.equal(result.status, 200);
      assert.equal(result.body.data.id, scheduleA);
    }
  );

  await t.test(
    'non-owner cannot read schedule details',
    async () => {
      const result = await request(
        `/${scheduleA}`,
        { user: 'user-b' }
      );

      assert.equal(result.status, 404);
    }
  );

  await t.test(
    'invalid schedule ID is rejected',
    async () => {
      const result = await request(
        '/invalid-id',
        { user: 'user-a' }
      );

      assert.equal(result.status, 400);
    }
  );
});
