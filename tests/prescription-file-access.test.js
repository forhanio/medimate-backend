'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const {
  createPrescriptionRouter,
} = require('../src/routes/prescription.routes');

const id = '123e4567-e89b-42d3-a456-426614174001';
const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');

test('Secure prescription file access', async (t) => {
  const calls = [];

  let owned = true;
  let missing = false;
  let storageFailure = false;
  let wrongSize = false;
  let invalidBytes = false;
  let wrongMime = false;

  const app = express();

  app.use(
    '/api/prescriptions',
    createPrescriptionRouter({
      uploadEnabled: false,

      authMiddleware(req, res, next) {
        const token = req.get('authorization');

        if (token === 'Bearer unverified') {
          return res.status(403).json({
            success: false,
          });
        }

        if (
          token !== 'Bearer valid' &&
          token !== 'Bearer unsynced'
        ) {
          return res.status(401).json({
            success: false,
          });
        }

        req.auth = {
          uid: token === 'Bearer unsynced'
            ? 'unsynced'
            : 'firebase-qa',
        };

        next();
      },

      findUser: async (uid) =>
        uid === 'unsynced'
          ? null
          : { id: 'postgres-user-qa' },

      repository: {
        async findPrescriptionByIdForUser(
          prescriptionId,
          userId
        ) {
          calls.push([
            'lookup',
            prescriptionId,
            userId,
          ]);

          if (!owned) return null;

          return {
            id: prescriptionId,
            patient_profile_id:
              '123e4567-e89b-42d3-a456-426614174000',
            file_key: 'a'.repeat(32),
            original_filename: 'QA prescription.pdf',
            mime_type: wrongMime
              ? 'image/png'
              : 'application/pdf',
            file_size_bytes: wrongSize
              ? pdf.length + 1
              : pdf.length,
          };
        },
      },

      storage: {
        async read(key) {
          calls.push(['read', key]);

          if (missing) {
            const error = new Error('PRIVATE_PATH');
            error.code = 'ENOENT';
            throw error;
          }

          if (storageFailure) {
            throw new Error('PRIVATE_STORAGE_PATH');
          }

          return invalidBytes
            ? Buffer.alloc(pdf.length, 0x41)
            : pdf;
        },
      },
    })
  );

  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve) =>
    server.once('listening', resolve)
  );

  t.after(async () => {
    server.closeAllConnections();

    await new Promise((resolve, reject) =>
      server.close((error) =>
        error ? reject(error) : resolve()
      )
    );
  });

  const base = `http://127.0.0.1:${
    server.address().port
  }/api/prescriptions`;

  async function request(
    path = `/${id}/file`,
    token = 'valid'
  ) {
    return fetch(base + path, {
      headers: token === null
        ? {}
        : { Authorization: `Bearer ${token}` },
    });
  }

  function reset() {
    calls.length = 0;
    owned = true;
    missing = false;
    storageFailure = false;
    wrongSize = false;
    invalidBytes = false;
    wrongMime = false;
  }

  await t.test(
    'returns owned PDF with secure headers',
    async () => {
      reset();

      const response = await request();
      const body = Buffer.from(
        await response.arrayBuffer()
      );

      assert.equal(response.status, 200);
      assert.deepEqual(body, pdf);
      assert.equal(
        response.headers.get('content-type'),
        'application/pdf'
      );
      assert.equal(
        response.headers.get('cache-control'),
        'no-store'
      );
      assert.equal(
        response.headers.get('x-content-type-options'),
        'nosniff'
      );
      assert.match(
        response.headers.get('content-disposition'),
        /^inline;/
      );
      assert.equal(
        response.headers.get('content-length'),
        String(pdf.length)
      );

      assert.deepEqual(calls, [
        ['lookup', id, 'postgres-user-qa'],
        ['read', 'a'.repeat(32)],
      ]);
    }
  );

  await t.test(
    'rejects requests without authentication',
    async () => {
      reset();

      const response = await request(
        `/${id}/file`,
        null
      );

      assert.equal(response.status, 401);
      assert.equal(
        response.headers.get('cache-control'),
        'no-store'
      );
      assert.equal(
        response.headers.get('x-content-type-options'),
        'nosniff'
      );
      assert.equal(calls.length, 0);
    }
  );

  await t.test(
    'rejects unverified users',
    async () => {
      reset();

      const response = await request(
        `/${id}/file`,
        'unverified'
      );

      assert.equal(response.status, 403);
      assert.equal(
        response.headers.get('cache-control'),
        'no-store'
      );
      assert.equal(
        response.headers.get('x-content-type-options'),
        'nosniff'
      );
      assert.equal(calls.length, 0);
    }
  );

  await t.test(
    'rejects invalid prescription IDs',
    async () => {
      reset();

      const response = await request(
        '/invalid-id/file'
      );

      assert.equal(response.status, 400);
      assert.equal(calls.length, 0);
    }
  );

  await t.test(
    'does not read files for other users',
    async () => {
      reset();
      owned = false;

      const response = await request();

      assert.equal(response.status, 404);
      assert.deepEqual(calls, [
        ['lookup', id, 'postgres-user-qa'],
      ]);
    }
  );

  await t.test(
    'rejects unsynchronized accounts',
    async () => {
      reset();

      const response = await request(
        `/${id}/file`,
        'unsynced'
      );

      assert.equal(response.status, 409);
      assert.equal(calls.length, 0);
    }
  );

  await t.test(
    'handles missing private files safely',
    async () => {
      reset();
      missing = true;

      const response = await request();
      const body = await response.text();

      assert.equal(response.status, 404);
      assert.equal(
        body.includes('PRIVATE_PATH'),
        false
      );
    }
  );

  await t.test(
    'sanitizes storage failures',
    async () => {
      reset();
      storageFailure = true;

      const response = await request();
      const body = await response.text();

      assert.equal(response.status, 503);
      assert.equal(
        body.includes('PRIVATE_STORAGE_PATH'),
        false
      );
      assert.equal(
        body.includes('a'.repeat(32)),
        false
      );
    }
  );


  await t.test(
    'rejects unsupported bytes even when file size matches',
    async () => {
      reset();
      invalidBytes = true;

      const response = await request();
      const body = await response.text();

      assert.equal(response.status, 503);
      assert.equal(body.includes('AAAAAA'), false);
      assert.equal(
        response.headers.get('cache-control'),
        'no-store'
      );
      assert.equal(
        response.headers.get('x-content-type-options'),
        'nosniff'
      );
    }
  );

  await t.test(
    'rejects actual PDF bytes declared as PNG',
    async () => {
      reset();
      wrongMime = true;

      const response = await request();
      const body = await response.text();

      assert.equal(response.status, 503);
      assert.equal(body.includes('%PDF'), false);
      assert.equal(
        response.headers.get('cache-control'),
        'no-store'
      );
    }
  );

  await t.test(
    'adds no-store headers to missing file response',
    async () => {
      reset();
      missing = true;

      const response = await request();

      assert.equal(response.status, 404);
      assert.equal(
        response.headers.get('cache-control'),
        'no-store'
      );
      assert.equal(
        response.headers.get('x-content-type-options'),
        'nosniff'
      );
    }
  );

  await t.test(
    'rejects file size mismatches',
    async () => {
      reset();
      wrongSize = true;

      const response = await request();

      assert.equal(response.status, 503);
    }
  );
});
