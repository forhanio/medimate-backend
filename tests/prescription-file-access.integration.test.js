'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const express = require('express');

const { pool } = require('../src/config/database');
const {
  withTransaction,
} = require('../src/database/transaction');
const {
  createUser,
  findUserByFirebaseUid,
} = require('../src/repositories/user.repository');
const {
  createPatient,
} = require('../src/repositories/patient.repository');
const {
  createPrescriptionForUser,
  findPrescriptionByIdForUser,
} = require('../src/repositories/prescription.repository');
const {
  createLocalPrescriptionStorage,
} = require('../src/storage/local-prescription-storage');
const {
  createPrescriptionRouter,
} = require('../src/routes/prescription.routes');

function makeUser() {
  const suffix = randomUUID().replace(/-/g, '').slice(0, 20);

  return {
    username: `file_${suffix}`,
    email: `file_${suffix}@example.invalid`,
    firebaseUid: randomUUID(),
  };
}

async function withRollback(callback) {
  const marker = new Error('ROLLBACK_FILE_ACCESS_TEST');
  let failure;

  await assert.rejects(
    withTransaction(async (client) => {
      try {
        await callback(client);
      } catch (error) {
        failure = error;
      }

      // Always roll back the synthetic database fixture.
      throw marker;
    }),
    (error) => error === marker
  );

  if (failure) throw failure;
}

test('Prescription file: PostgreSQL and filesystem HTTP integration',
  async () => {
    const directory = await fs.mkdtemp(
      path.join(os.tmpdir(), 'medimate-file-access-')
    );

    let server;

    try {
      const storage = createLocalPrescriptionStorage({
        directory,
        projectDirectory: process.cwd(),
      });

      await storage.ensureReady();

      await withRollback(async (client) => {
        const ownerInput = makeUser();
        const otherInput = makeUser();

        const owner = await createUser(ownerInput, client);
        const other = await createUser(otherInput, client);

        const patient = await createPatient(
          owner.id,
          {
            display_name: 'Synthetic File Access Patient',
            relationship: 'OTHER',
            timezone: 'Asia/Dhaka',
          },
          client
        );

        const bytes = Buffer.from(
          '%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n'
        );

        const saved = await storage.save(bytes);

        const created = await createPrescriptionForUser(
          owner.id,
          {
            patient_profile_id: patient.id,
            file_key: saved.key,
            original_filename: 'synthetic-access.pdf',
            mime_type: 'application/pdf',
            file_size_bytes: bytes.length,
            prescription_date: '2026-11-20',
          },
          client
        );

        assert.ok(created?.id);

        let storageReadCount = 0;

        const monitoredStorage = {
          async read(key) {
            storageReadCount++;
            return storage.read(key);
          },
        };

        const app = express();

        app.use(
          '/api/prescriptions',
          createPrescriptionRouter({
            uploadEnabled: false,

            authMiddleware(req, res, next) {
              const authorization =
                req.get('authorization');

              if (authorization === 'Bearer owner') {
                req.auth = { uid: ownerInput.firebaseUid };
                return next();
              }

              if (authorization === 'Bearer other') {
                req.auth = { uid: otherInput.firebaseUid };
                return next();
              }

              return res.status(401).json({
                success: false,
              });
            },

            findUser: (firebaseUid) =>
              findUserByFirebaseUid(
                firebaseUid,
                client
              ),

            repository: {
              findPrescriptionByIdForUser: (
                prescriptionId,
                userId
              ) => findPrescriptionByIdForUser(
                prescriptionId,
                userId,
                client
              ),
            },

            storage: monitoredStorage,
          })
        );

        server = app.listen(0, '127.0.0.1');

        await new Promise((resolve) =>
          server.once('listening', resolve)
        );

        const url =
          `http://127.0.0.1:${server.address().port}` +
          `/api/prescriptions/${created.id}/file`;

        async function request(token) {
          return fetch(url, {
            headers: token
              ? { Authorization: `Bearer ${token}` }
              : {},
          });
        }

        // Real PostgreSQL owner lookup + real file read.
        const allowed = await request('owner');
        const responseBytes = Buffer.from(
          await allowed.arrayBuffer()
        );

        assert.equal(allowed.status, 200);
        assert.deepEqual(responseBytes, bytes);
        assert.equal(
          allowed.headers.get('content-type'),
          'application/pdf'
        );
        assert.equal(
          allowed.headers.get('cache-control'),
          'no-store'
        );
        assert.equal(storageReadCount, 1);

        // Another database user cannot retrieve the bytes.
        const forbidden = await request('other');

        assert.equal(forbidden.status, 404);
        assert.equal(storageReadCount, 1);

        // Authentication is required before storage read.
        const anonymous = await request(null);

        assert.equal(anonymous.status, 401);
        assert.equal(
          anonymous.headers.get('cache-control'),
          'no-store'
        );
        assert.equal(storageReadCount, 1);

        // Metadata remains, but the private file is missing.
        await storage.remove(saved.key);

        const missing = await request('owner');
        const missingBody = await missing.text();

        assert.equal(missing.status, 404);
        assert.equal(
          missingBody.includes(saved.key),
          false
        );

        // Repeated successful authorization must not
        // expose the private file key in response headers.
        for (const [name, response] of [
          ['cross-user', forbidden],
          ['anonymous', anonymous],
          ['missing-file', missing],
        ]) {
          const headers = JSON.stringify(
            Object.fromEntries(response.headers)
          );

          assert.equal(
            headers.includes(saved.key),
            false,
            `${name}: private key leaked in headers`
          );
        }
      });
    } finally {
      if (server) {
        server.closeAllConnections();

        await new Promise((resolve, reject) =>
          server.close((error) =>
            error ? reject(error) : resolve()
          )
        );
      }

      await fs.rm(directory, {
        recursive: true,
        force: true,
      });

      await pool.end();
    }
  }
);
