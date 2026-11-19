'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const {
  parsePrescriptionUpload,
} = require('../src/middleware/prescription-upload.middleware');

const {
  createPrescriptionUploadController,
} = require('../src/controllers/prescription-upload.controller');

const {
  PrescriptionUploadError,
} = require('../src/services/prescription-upload.service');

const patientId = '123e4567-e89b-42d3-a456-426614174000';
const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');

function makeForm({
  file = pdf,
  mimeType = 'application/pdf',
  patient = patientId,
} = {}) {
  const form = new FormData();

  form.set('patient_id', patient);

  if (file !== null) {
    form.append(
      'file',
      new Blob([file], { type: mimeType }),
      'synthetic.pdf'
    );
  }

  return form;
}

async function withServer(callback) {
  const calls = [];
  let uploadBehavior = null;

  function authMiddleware(req, res, next) {
    calls.push('auth');

    if (req.headers.authorization !== 'Bearer valid') {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
    }

    req.auth = { uid: 'synthetic-firebase-uid' };
    next();
  }

  const service = {
    async upload(input) {
      calls.push('service');

      if (uploadBehavior) {
        return uploadBehavior(input);
      }

      assert.equal(
        input.firebaseUid,
        'synthetic-firebase-uid'
      );

      assert.equal(input.upload.patientId, patientId);
      assert.equal(input.upload.mimeType, 'application/pdf');
      assert.deepEqual(input.upload.buffer, pdf);

      return {
        id: 'synthetic-prescription-id',
        patient_profile_id: patientId,
        mime_type: 'application/pdf',
        file_size_bytes: String(pdf.length),
      };
    },
  };

  const controller = createPrescriptionUploadController({
    service,
  });

  const app = express();

  // TEST ONLY: this route is not registered in src/app.js.
  app.post(
    '/test-prescription-upload',
    authMiddleware,
    (req, res, next) => {
      calls.push('parser');
      next();
    },
    parsePrescriptionUpload,
    controller.upload
  );

  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1');
    listener.once('listening', () => resolve(listener));
    listener.once('error', reject);
  });

  try {
    await callback({
      url: `http://127.0.0.1:${server.address().port}/test-prescription-upload`,
      calls,
      setUploadBehavior(fn) {
        uploadBehavior = fn;
      },
    });
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) =>
        error ? reject(error) : resolve()
      );
    });
  }
}

async function send(url, {
  token = 'valid',
  body = makeForm(),
} = {}) {
  const headers = {};

  if (token !== null) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body,
  });

  return {
    status: response.status,
    body: await response.json(),
  };
}

test('authenticated multipart request returns 201', async () => {
  await withServer(async ({ url, calls }) => {
    const result = await send(url);

    assert.equal(result.status, 201);
    assert.equal(result.body.success, true);
    assert.equal(
      result.body.data.id,
      'synthetic-prescription-id'
    );
    assert.equal(
      JSON.stringify(result.body).includes('file_key'),
      false
    );
    assert.deepEqual(calls, [
      'auth',
      'parser',
      'service',
    ]);
  });
});

test('rejects missing token before parsing upload', async () => {
  await withServer(async ({ url, calls }) => {
    const result = await send(url, { token: null });

    assert.equal(result.status, 401);
    assert.deepEqual(calls, ['auth']);
  });
});

test('rejects invalid token before parsing upload', async () => {
  await withServer(async ({ url, calls }) => {
    const result = await send(url, {
      token: 'invalid',
    });

    assert.equal(result.status, 401);
    assert.deepEqual(calls, ['auth']);
  });
});

test('rejects file MIME mismatch before service', async () => {
  await withServer(async ({ url, calls }) => {
    const result = await send(url, {
      body: makeForm({
        mimeType: 'image/png',
      }),
    });

    assert.equal(result.status, 422);
    assert.deepEqual(calls, ['auth', 'parser']);
  });
});

test('rejects missing file before service', async () => {
  await withServer(async ({ url, calls }) => {
    const result = await send(url, {
      body: makeForm({ file: null }),
    });

    assert.equal(result.status, 400);
    assert.deepEqual(calls, ['auth', 'parser']);
  });
});

test('maps patient ownership errors to 404', async () => {
  await withServer(async ({
    url,
    calls,
    setUploadBehavior,
  }) => {
    setUploadBehavior(async () => {
      throw new PrescriptionUploadError(
        'PATIENT_NOT_FOUND',
        404
      );
    });

    const result = await send(url);

    assert.equal(result.status, 404);
    assert.equal(result.body.success, false);
    assert.deepEqual(calls, [
      'auth',
      'parser',
      'service',
    ]);
  });
});

test('sanitizes unexpected service exceptions', async () => {
  await withServer(async ({
    url,
    setUploadBehavior,
  }) => {
    setUploadBehavior(async () => {
      throw new Error('PRIVATE_DATABASE_CREDENTIALS');
    });

    const result = await send(url);

    assert.equal(result.status, 503);
    assert.equal(
      JSON.stringify(result.body)
        .includes('PRIVATE_DATABASE_CREDENTIALS'),
      false
    );
  });
});
