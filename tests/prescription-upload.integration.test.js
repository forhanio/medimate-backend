'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const express = require('express');

const { pool } = require('../src/config/database');
const { withTransaction } = require('../src/database/transaction');

const {
  createUser,
  findUserByFirebaseUid,
} = require('../src/repositories/user.repository');

const {
  createPatient,
  findPatientByIdForUser,
} = require('../src/repositories/patient.repository');

const {
  createPrescriptionForUser,
  findPrescriptionByIdForUser,
  deletePrescriptionForUser,
} = require('../src/repositories/prescription.repository');
const { createPrescriptionRouter } = require('../src/routes/prescription.routes');
const { createConfiguredPrescriptionStorage } = require('../src/config/prescription-storage');
const { processPrescriptionFileDeletion } = require('../src/services/prescription-file-deletions.service');
const { getDisposableIntegrationDatabaseName, assertCurrentDatabase } = require('./helpers/integration-database');

const {
  createLocalPrescriptionStorage,
} = require('../src/storage/local-prescription-storage');

const {
  createPrescriptionUploadService,
  PrescriptionUploadError,
} = require('../src/services/prescription-upload.service');

const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n'
);

function testUser() {
  const suffix = randomUUID().replace(/-/g, '').slice(0, 20);

  return {
    username: `upl_${suffix}`,
    email: `upl_${suffix}@example.invalid`,
    firebaseUid: randomUUID(),
  };
}

async function rollbackAfter(callback) {
  const rollbackMarker = new Error(
    'ROLLBACK_SYNTHETIC_UPLOAD_TEST'
  );

  await assert.rejects(
    withTransaction(async (client) => {
      await callback(client);
      throw rollbackMarker;
    }),
    (error) => error === rollbackMarker
  );
}

async function createFixture(client) {
  const ownerData = testUser();
  const otherData = testUser();

  const owner = await createUser(ownerData, client);
  const other = await createUser(otherData, client);

  const patient = await createPatient(
    owner.id,
    {
      display_name: 'Synthetic Upload Integration Patient',
      relationship: 'OTHER',
      timezone: 'Asia/Dhaka',
    },
    client
  );

  return {
    owner,
    other,
    patient,
    firebaseUid: ownerData.firebaseUid,
  };
}

function makeUpload(patientId) {
  return {
    patientId,
    originalFilename: 'synthetic-test.pdf',
    mimeType: 'application/pdf',
    prescriptionDate: '2026-11-15',
    size: PDF.length,
    buffer: Buffer.from(PDF),
  };
}

async function withPrivateStorage(callback) {
  const directory = await fs.mkdtemp(
    path.join(os.tmpdir(), 'medimate-upload-integration-')
  );

  await fs.chmod(directory, 0o700);

  try {
    const storage = createLocalPrescriptionStorage({
      directory,
    });

    await callback({ directory, storage });
  } finally {
    // This is a dedicated test-owned temporary directory.
    // Never use the configured development prescription directory.
    await fs.rm(directory, {
      recursive: true,
      force: true,
    });
  }
}

function makeService(client, storage, overrides = {}) {
  return createPrescriptionUploadService({
    storage,

    findUser: (uid) =>
      findUserByFirebaseUid(uid, client),

    findPatient: (patientId, userId) =>
      findPatientByIdForUser(patientId, userId, client),

    createPrescription: (userId, metadata) =>
      createPrescriptionForUser(userId, metadata, client),

    ...overrides,
  });
}

test('Prescription upload: real PostgreSQL + filesystem', async (t) => {
  t.after(async () => {
    await pool.end();
  });

  await t.test('private cloud upload survives adapter recreation and owner deletion retries', async () => {
    const expectedDatabase = getDisposableIntegrationDatabaseName();
    await rollbackAfter(async (client) => {
      await assertCurrentDatabase(client, expectedDatabase);
      const { owner, other, patient, firebaseUid } = await createFixture(client);
      const objects = new Map();
      let failDeletion = true;
      const config = {
        env: {
          PRESCRIPTION_STORAGE_DRIVER: 'supabase',
          SUPABASE_STORAGE_URL: 'https://medimate-test.supabase.co',
          SUPABASE_STORAGE_BUCKET: 'prescriptions',
          SUPABASE_STORAGE_SECRET_KEY: 'sb_secret_synthetic',
        },
        fetchImpl: async (url, request) => {
          assert.equal(request.headers.apikey, 'sb_secret_synthetic');
          assert.equal(request.redirect, 'error');
          const endpoint = new URL(url).pathname;
          const objectName = endpoint.split('/').at(-1);
          if (endpoint === '/storage/v1/bucket/prescriptions') {
            return Response.json({ id: 'prescriptions', public: false });
          }
          if (request.method === 'POST') {
            assert.match(endpoint, /^\/storage\/v1\/object\/prescriptions\/[a-f0-9]{32}$/);
            assert.equal(request.headers['x-upsert'], 'false');
            assert.equal(request.headers['Content-Type'], 'application/pdf');
            objects.set(objectName, request.body);
            return Response.json({}, { status: 201 });
          }
          if (request.method === 'DELETE') {
            assert.equal(endpoint, '/storage/v1/object/prescriptions');
            if (failDeletion) return new Response(null, { status: 503 });
            const { prefixes } = JSON.parse(request.body);
            assert.equal(prefixes.length, 1);
            objects.delete(prefixes[0]);
            return Response.json([]);
          }
          assert.match(endpoint, /^\/storage\/v1\/object\/authenticated\/prescriptions\/[a-f0-9]{32}$/);
          return objects.has(objectName)
            ? new Response(objects.get(objectName))
            : new Response(null, { status: 404 });
        },
      };
      const service = makeService(client, createConfiguredPrescriptionStorage(config));
      const uploaded = await service.upload({ firebaseUid, upload: makeUpload(patient.id) });
      assert.equal(Object.hasOwn(uploaded, 'file_key'), false);
      assert.equal(objects.size, 1);

      const storage = createConfiguredPrescriptionStorage(config);
      const app = express().use(createPrescriptionRouter({
        authMiddleware: (req, res, next) => {
          const token = req.get('Authorization');
          if (token !== 'Bearer owner' && token !== 'Bearer other') return res.sendStatus(401);
          req.auth = { uid: token === 'Bearer owner' ? 'owner' : 'other' };
          next();
        },
        findUser: async (uid) => uid === 'owner' ? owner : other,
        repository: {
          findPrescriptionByIdForUser: (id, userId) => findPrescriptionByIdForUser(id, userId, client),
          deletePrescriptionForUser: (id, userId) => deletePrescriptionForUser(id, userId, client),
        },
        storage,
      }));
      const server = app.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const baseUrl = `http://127.0.0.1:${server.address().port}/${uploaded.id}`;
      try {
        const ownerHeaders = { Authorization: 'Bearer owner' };
        const otherHeaders = { Authorization: 'Bearer other' };
        assert.equal((await fetch(`${baseUrl}/file`)).status, 401);
        assert.equal((await fetch(`${baseUrl}/file`, { headers: otherHeaders })).status, 404);
        assert.equal((await fetch(baseUrl, { method: 'DELETE', headers: otherHeaders })).status, 404);
        const response = await fetch(`${baseUrl}/file`, { headers: ownerHeaders });
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.deepEqual(Buffer.from(await response.arrayBuffer()), PDF);
        assert.equal((await fetch(baseUrl, { method: 'DELETE', headers: ownerHeaders })).status, 204);
        assert.equal((await fetch(`${baseUrl}/file`, { headers: ownerHeaders })).status, 404);

        const transaction = (action) => action(client);
        assert.equal(await processPrescriptionFileDeletion(storage, transaction), 'retry');
        assert.equal(await processPrescriptionFileDeletion(storage, transaction), 'empty');
        assert.equal(objects.size, 1);
        failDeletion = false;
        const objectName = objects.keys().next().value;
        await client.query(`UPDATE medimate_private.prescription_file_deletions
          SET next_attempt_at = NOW() WHERE file_key = $1`, [`supabase/${objectName}`]);
        assert.equal(await processPrescriptionFileDeletion(storage, transaction), 'processed');
        assert.equal(await processPrescriptionFileDeletion(storage, transaction), 'empty');
        assert.equal(objects.size, 0);
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    });
  });

  await t.test(
    'saves private file and inserts metadata for owned patient',
    async () => {
      await withPrivateStorage(async ({ directory, storage }) => {
        await rollbackAfter(async (client) => {
          const fixture = await createFixture(client);
          const service = makeService(client, storage);

          const created = await service.upload({
            firebaseUid: fixture.firebaseUid,
            upload: makeUpload(fixture.patient.id),
          });

          assert.ok(created.id);
          assert.equal(
            created.patient_profile_id,
            fixture.patient.id
          );

          assert.equal(
            Object.hasOwn(created, 'file_key'),
            false
          );

          const result = await client.query(
            `
              SELECT file_key, mime_type, file_size_bytes
              FROM public.prescriptions
              WHERE id = $1
            `,
            [created.id]
          );

          assert.equal(result.rowCount, 1);

          const record = result.rows[0];
          assert.equal(
            record.mime_type,
            'application/pdf'
          );

          const stored = await storage.read(
            record.file_key
          );

          assert.deepEqual(stored, PDF);

          const info = await fs.stat(
            path.join(directory, record.file_key)
          );

          assert.equal(info.mode & 0o777, 0o600);
          assert.equal(
            Number(record.file_size_bytes),
            PDF.length
          );
        });
      });
    }
  );

  await t.test(
    'rejects another user before storing any file',
    async () => {
      await withPrivateStorage(async ({ directory, storage }) => {
        await rollbackAfter(async (client) => {
          const fixture = await createFixture(client);

          const service = makeService(
            client,
            storage,
            {
              findUser: async () => fixture.other,
            }
          );

          await assert.rejects(
            service.upload({
              firebaseUid: fixture.firebaseUid,
              upload: makeUpload(fixture.patient.id),
            }),
            (error) =>
              error instanceof PrescriptionUploadError &&
              error.statusCode === 404
          );

          assert.deepEqual(
            await fs.readdir(directory),
            []
          );
        });
      });
    }
  );

  await t.test(
    'removes saved file when INSERT returns no row',
    async () => {
      await withPrivateStorage(async ({ directory, storage }) => {
        await rollbackAfter(async (client) => {
          const fixture = await createFixture(client);

          const service = makeService(
            client,
            storage,
            {
              // Actual INSERT ... SELECT using another user ID
              // must return no rows due to ownership.
              createPrescription: (userId, metadata) =>
                createPrescriptionForUser(
                  fixture.other.id,
                  metadata,
                  client
                ),
            }
          );

          await assert.rejects(
            service.upload({
              firebaseUid: fixture.firebaseUid,
              upload: makeUpload(fixture.patient.id),
            }),
            (error) =>
              error instanceof PrescriptionUploadError &&
              error.statusCode === 404
          );

          assert.deepEqual(
            await fs.readdir(directory),
            []
          );

          const result = await client.query(
            'SELECT COUNT(*)::int AS count FROM public.prescriptions WHERE patient_profile_id = $1',
            [fixture.patient.id]
          );

          assert.equal(result.rows[0].count, 0);
        });
      });
    }
  );

  await t.test(
    'retains file when database response becomes ambiguous',
    async () => {
      await withPrivateStorage(async ({ directory, storage }) => {
        await rollbackAfter(async (client) => {
          const fixture = await createFixture(client);

          const service = makeService(
            client,
            storage,
            {
              createPrescription: async (userId, metadata) => {
                // Run a real SQL INSERT, then simulate loss
                // of the response at the service boundary.
                await createPrescriptionForUser(
                  userId,
                  metadata,
                  client
                );

                throw new Error(
                  'SYNTHETIC_LOST_DATABASE_RESPONSE'
                );
              },
            }
          );

          await assert.rejects(
            service.upload({
              firebaseUid: fixture.firebaseUid,
              upload: makeUpload(fixture.patient.id),
            }),
            (error) =>
              error instanceof PrescriptionUploadError &&
              error.code === 'PRESCRIPTION_UPLOAD_FAILED' &&
              error.statusCode === 503 &&
              !error.message.includes('SYNTHETIC_LOST')
          );

          const files = await fs.readdir(directory);

          assert.equal(files.length, 1);
          assert.match(files[0], /^[a-f0-9]{32}$/);
          assert.deepEqual(
            await storage.read(files[0]),
            PDF
          );

          // The test fixture rolls back this INSERT.
          // The temporary file is removed by test cleanup.
        });
      });
    }
  );
});
