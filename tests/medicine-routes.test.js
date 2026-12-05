'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const {
  createMedicineRouter,
} = require('../src/routes/medicine.routes');

const patientId = '123e4567-e89b-42d3-a456-426614174000';
const medicineId = '123e4567-e89b-42d3-a456-426614174001';
const otherPatientId = '123e4567-e89b-42d3-a456-426614174002';

const validInput = {
  patient_profile_id: patientId,
  name: 'Synthetic Test Medicine',
  strength: '100 mg',
  dosage_form: 'Tablet',
  stock_quantity: 20,
  refill_threshold: 5,
  stock_unit: 'tablets',
  instructions: null,
};

function makeRecord(overrides = {}) {
  return {
    id: medicineId,
    ...validInput,
    stock_quantity: '20.000',
    refill_threshold: '5.000',
    refill_needed: false,
    is_active: true,
    created_at: '2026-11-12T00:00:00.000Z',
    updated_at: '2026-11-12T00:00:00.000Z',
    ...overrides,
  };
}

test('Protected medicine REST API', async (t) => {
  let overrides = {};
  const calls = [];

  const defaultRepository = {
    async createMedicine(userId, data) {
      calls.push(['create', userId, data]);
      return makeRecord(data);
    },

    async listMedicinesForPatient(id, userId) {
      calls.push(['list', id, userId]);
      return [makeRecord()];
    },

    async findMedicineByIdForUser(id, userId) {
      calls.push(['get', id, userId]);
      return makeRecord();
    },

    async updateMedicineForUser(id, userId, data) {
      calls.push(['update', id, userId, data]);
      return makeRecord(data);
    },

    async deactivateMedicineForUser(id, userId) {
      calls.push(['deactivate', id, userId]);
      return makeRecord({ is_active: false });
    },
  };

  const repository = Object.fromEntries(
    Object.entries(defaultRepository).map(([name, fn]) => [
      name,
      (...args) => (overrides[name] ?? fn)(...args),
    ])
  );

  const authMiddleware = (req, res, next) => {
    const authorization = req.headers.authorization;

    if (
      authorization !== 'Bearer valid' &&
      authorization !== 'Bearer unsynced'
    ) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
    }

    req.auth = {
      uid:
        authorization === 'Bearer unsynced'
          ? 'firebase-unsynced'
          : 'firebase-test-user',
      email: 'test@example.invalid',
      emailVerified: true,
    };

    next();
  };

  const app = express();
  app.use(express.json());

  app.use(
    '/api/medicines',
    createMedicineRouter({
      authMiddleware,

      findUser: async (uid) =>
        uid === 'firebase-unsynced'
          ? null
          : { id: 'postgres-user-123' },

      findPatient: async (id, userId) => {
        calls.push(['patient', id, userId]);

        if (id === otherPatientId) return null;

        return { id, user_id: userId };
      },

      repository,
    })
  );

  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1');

    listener.once('listening', () => resolve(listener));
    listener.once('error', reject);
  });

  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) =>
        error ? reject(error) : resolve()
      );
    });
  });

  const baseUrl =
    `http://127.0.0.1:${server.address().port}`;

  async function request(
    method,
    path,
    { body, token = 'valid' } = {}
  ) {
    const headers = {};

    if (token !== null) {
      headers.Authorization = `Bearer ${token}`;
    }

    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      ...(body === undefined
        ? {}
        : { body: JSON.stringify(body) }),
    });

    return {
      status: response.status,
      body: await response.json(),
    };
  }

  function reset() {
    overrides = {};
    calls.length = 0;
  }

  await t.test('rejects unauthenticated requests', async () => {
    reset();

    const result = await request(
      'GET',
      `/api/medicines?patient_id=${patientId}`,
      { token: null }
    );

    assert.equal(result.status, 401);
    assert.equal(result.body.success, false);
    assert.equal(calls.length, 0);
  });

  await t.test('creates an owned medicine', async () => {
    reset();

    const result = await request(
      'POST',
      '/api/medicines',
      { body: validInput }
    );

    assert.equal(result.status, 201);
    assert.equal(result.body.success, true);
    assert.equal(result.body.data.name, validInput.name);
    assert.equal(calls[0][0], 'create');
    assert.equal(calls[0][1], 'postgres-user-123');
  });

  await t.test('rejects client-supplied user_id', async () => {
    reset();

    const result = await request(
      'POST',
      '/api/medicines',
      {
        body: {
          ...validInput,
          user_id: 'spoofed-user',
        },
      }
    );

    assert.equal(result.status, 422);
    assert.equal(calls.length, 0);
  });

  await t.test('rejects medicine creation for an inaccessible patient', async () => {
    reset();

    overrides.createMedicine = async () => null;

    const result = await request(
      'POST',
      '/api/medicines',
      {
        body: {
          ...validInput,
          patient_profile_id: otherPatientId,
        },
      }
    );

    assert.equal(result.status, 404);
    assert.equal(result.body.success, false);
  });

  await t.test('lists medicines for an owned patient', async () => {
    reset();

    const result = await request(
      'GET',
      `/api/medicines?patient_id=${patientId}`
    );

    assert.equal(result.status, 200);
    assert.equal(result.body.data.length, 1);
    assert.equal(calls[0][0], 'patient');
    assert.equal(calls[1][0], 'list');
  });

  await t.test('blocks listing an inaccessible patient', async () => {
    reset();

    const result = await request(
      'GET',
      `/api/medicines?patient_id=${otherPatientId}`
    );

    assert.equal(result.status, 404);
    assert.equal(
      calls.some(([method]) => method === 'list'),
      false
    );
  });

  await t.test('rejects missing patient list query', async () => {
    reset();

    const result = await request('GET', '/api/medicines');

    assert.equal(result.status, 400);
    assert.equal(calls.length, 0);
  });

  await t.test('reads an owned medicine', async () => {
    reset();

    const result = await request(
      'GET',
      `/api/medicines/${medicineId}`
    );

    assert.equal(result.status, 200);
    assert.equal(result.body.data.id, medicineId);
    assert.equal(calls[0][0], 'get');
  });

  await t.test('returns 404 for inaccessible medicine', async () => {
    reset();

    overrides.findMedicineByIdForUser = async () => null;

    const result = await request(
      'GET',
      `/api/medicines/${medicineId}`
    );

    assert.equal(result.status, 404);
  });

  await t.test('rejects invalid medicine UUID', async () => {
    reset();

    const result = await request(
      'GET',
      '/api/medicines/invalid-id'
    );

    assert.equal(result.status, 400);
    assert.equal(calls.length, 0);
  });

  await t.test('updates an owned medicine', async () => {
    reset();

    const result = await request(
      'PATCH',
      `/api/medicines/${medicineId}`,
      {
        body: {
          name: 'Updated Synthetic Medicine',
          stock_quantity: 9.125,
        },
      }
    );

    assert.equal(result.status, 200);
    assert.equal(
      result.body.data.name,
      'Updated Synthetic Medicine'
    );
    assert.equal(calls[0][0], 'update');
    assert.equal(calls[0][3].stock_quantity, 9.125);
  });

  await t.test('rejects changing medicine patient ownership', async () => {
    reset();

    const result = await request(
      'PATCH',
      `/api/medicines/${medicineId}`,
      {
        body: {
          patient_profile_id: otherPatientId,
        },
      }
    );

    assert.equal(result.status, 422);
    assert.equal(calls.length, 0);
  });

  await t.test('rejects empty medicine updates', async () => {
    reset();

    const result = await request(
      'PATCH',
      `/api/medicines/${medicineId}`,
      { body: {} }
    );

    assert.equal(result.status, 422);
  });

  await t.test('deactivates an owned medicine', async () => {
    reset();

    const result = await request(
      'PATCH',
      `/api/medicines/${medicineId}/deactivate`
    );

    assert.equal(result.status, 200);
    assert.equal(result.body.data.is_active, false);
    assert.equal(calls[0][0], 'deactivate');
  });

  await t.test('rejects an unsynchronized account', async () => {
    reset();

    const result = await request(
      'GET',
      `/api/medicines/${medicineId}`,
      { token: 'unsynced' }
    );

    assert.equal(result.status, 409);
    assert.equal(result.body.success, false);
    assert.equal(calls.length, 0);
  });

  await t.test('sanitizes unexpected database errors', async () => {
    reset();

    overrides.findMedicineByIdForUser = async () => {
      throw new Error('PRIVATE_DATABASE_DETAILS');
    };

    const result = await request(
      'GET',
      `/api/medicines/${medicineId}`
    );

    assert.equal(result.status, 503);
    assert.equal(result.body.success, false);
    assert.equal(
      JSON.stringify(result.body).includes(
        'PRIVATE_DATABASE_DETAILS'
      ),
      false
    );
  });

  await t.test('maps database constraints to HTTP 422', async () => {
    reset();

    overrides.createMedicine = async () => {
      const error = new Error('Database constraint');
      error.code = '23514';
      throw error;
    };

    const result = await request(
      'POST',
      '/api/medicines',
      { body: validInput }
    );

    assert.equal(result.status, 422);
    assert.equal(result.body.success, false);
  });
});
