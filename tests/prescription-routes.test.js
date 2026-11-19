'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const {
  createPrescriptionRouter,
} = require('../src/routes/prescription.routes');

const patientId = '123e4567-e89b-42d3-a456-426614174000';
const prescriptionId =
  '123e4567-e89b-42d3-a456-426614174001';
const otherPatientId =
  '123e4567-e89b-42d3-a456-426614174002';

function makeRecord() {
  return {
    id: prescriptionId,
    patient_profile_id: patientId,
    file_key: 'a'.repeat(32),
    original_filename: 'synthetic-prescription.pdf',
    mime_type: 'application/pdf',
    file_size_bytes: '128',
    prescription_date: '2026-11-15',
    created_at: '2026-11-15T00:00:00.000Z',
    internal_secret: 'never-expose-this',
  };
}

test('Protected prescription metadata API', async (t) => {
  const calls = [];
  let overrides = {};

  const defaults = {
    async listPrescriptionsForPatient(id, userId) {
      calls.push(['list', id, userId]);
      return [makeRecord()];
    },

    async findPrescriptionByIdForUser(id, userId) {
      calls.push(['get', id, userId]);
      return makeRecord();
    },
  };

  const repository = Object.fromEntries(
    Object.entries(defaults).map(([name, fn]) => [
      name,
      (...args) =>
        (overrides[name] ?? fn)(...args),
    ])
  );

  function authMiddleware(req, res, next) {
    const authorization = req.headers.authorization;

    if (authorization === 'Bearer unverified') {
      return res.status(403).json({
        success: false,
        message: 'Email verification required',
      });
    }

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
      uid: authorization === 'Bearer unsynced'
        ? 'firebase-unsynced'
        : 'firebase-qa',
      emailVerified: true,
    };

    next();
  }

  const app = express();
  app.use(express.json());

  app.use(
    '/api/prescriptions',
    createPrescriptionRouter({
      authMiddleware,

      findUser: async (uid) =>
        uid === 'firebase-unsynced'
          ? null
          : { id: 'postgres-user-qa' },

      findPatient: async (id, userId) => {
        calls.push(['patient', id, userId]);

        return id === otherPatientId
          ? null
          : { id, user_id: userId };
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

  async function request(path, token = 'valid') {
    const headers = {};

    if (token !== null) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(
      `${baseUrl}${path}`,
      { headers }
    );

    return {
      status: response.status,
      body: await response.json(),
    };
  }

  function reset() {
    calls.length = 0;
    overrides = {};
  }

  await t.test('requires authentication', async () => {
    reset();

    const result = await request(
      `/api/prescriptions?patient_id=${patientId}`,
      null
    );

    assert.equal(result.status, 401);
    assert.equal(result.body.success, false);
    assert.equal(calls.length, 0);
  });

  await t.test('rejects unverified email', async () => {
    reset();

    const result = await request(
      `/api/prescriptions?patient_id=${patientId}`,
      'unverified'
    );

    assert.equal(result.status, 403);
    assert.equal(calls.length, 0);
  });

  await t.test('lists owned metadata safely', async () => {
    reset();

    const result = await request(
      `/api/prescriptions?patient_id=${patientId}`
    );

    assert.equal(result.status, 200);
    assert.equal(result.body.success, true);
    assert.equal(result.body.data.length, 1);
    assert.equal(
      result.body.data[0].original_filename,
      'synthetic-prescription.pdf'
    );

    assert.equal(
      Object.hasOwn(result.body.data[0], 'file_key'),
      false
    );

    assert.equal(
      Object.hasOwn(result.body.data[0], 'internal_secret'),
      false
    );

    assert.deepEqual(calls, [
      ['patient', patientId, 'postgres-user-qa'],
      ['list', patientId, 'postgres-user-qa'],
    ]);
  });

  await t.test('returns empty list for owned patient', async () => {
    reset();

    overrides.listPrescriptionsForPatient =
      async () => [];

    const result = await request(
      `/api/prescriptions?patient_id=${patientId}`
    );

    assert.equal(result.status, 200);
    assert.deepEqual(result.body.data, []);
  });

  await t.test('blocks inaccessible patient lists', async () => {
    reset();

    const result = await request(
      `/api/prescriptions?patient_id=${otherPatientId}`
    );

    assert.equal(result.status, 404);
    assert.equal(
      calls.some(([method]) => method === 'list'),
      false
    );
  });

  await t.test('rejects missing or invalid patient ID', async () => {
    reset();

    for (const path of [
      '/api/prescriptions',
      '/api/prescriptions?patient_id=invalid',
    ]) {
      const result = await request(path);

      assert.equal(result.status, 400);
      assert.equal(result.body.success, false);
    }

    assert.equal(calls.length, 0);
  });

  await t.test('rejects extra list query fields', async () => {
    reset();

    const result = await request(
      `/api/prescriptions?patient_id=${patientId}&user_id=spoofed`
    );

    assert.equal(result.status, 400);
    assert.equal(calls.length, 0);
  });

  await t.test('reads owned prescription without file key', async () => {
    reset();

    const result = await request(
      `/api/prescriptions/${prescriptionId}`
    );

    assert.equal(result.status, 200);
    assert.equal(result.body.data.id, prescriptionId);
    assert.equal(
      Object.hasOwn(result.body.data, 'file_key'),
      false
    );
    assert.equal(
      Object.hasOwn(result.body.data, 'internal_secret'),
      false
    );

    assert.deepEqual(calls, [
      ['get', prescriptionId, 'postgres-user-qa'],
    ]);
  });

  await t.test('rejects invalid prescription IDs', async () => {
    reset();

    const result = await request(
      '/api/prescriptions/invalid-id'
    );

    assert.equal(result.status, 400);
    assert.equal(calls.length, 0);
  });

  await t.test('hides inaccessible prescription details', async () => {
    reset();

    overrides.findPrescriptionByIdForUser =
      async () => null;

    const result = await request(
      `/api/prescriptions/${prescriptionId}`
    );

    assert.equal(result.status, 404);
    assert.equal(result.body.success, false);
  });

  await t.test('rejects unsynchronized Firebase users', async () => {
    reset();

    const result = await request(
      `/api/prescriptions?patient_id=${patientId}`,
      'unsynced'
    );

    assert.equal(result.status, 409);
    assert.equal(calls.length, 0);
  });

  await t.test('sanitizes repository failures', async () => {
    reset();

    overrides.findPrescriptionByIdForUser = async () => {
      throw new Error('PRIVATE_DATABASE_ERROR');
    };

    const result = await request(
      `/api/prescriptions/${prescriptionId}`
    );

    assert.equal(result.status, 503);
    assert.equal(result.body.success, false);
    assert.equal(
      JSON.stringify(result.body)
        .includes('PRIVATE_DATABASE_ERROR'),
      false
    );
  });
});
