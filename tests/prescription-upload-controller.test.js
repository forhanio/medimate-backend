'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createPrescriptionUploadController,
} = require('../src/controllers/prescription-upload.controller');

const {
  PrescriptionUploadError,
} = require('../src/services/prescription-upload.service');

function mockResponse() {
  return {
    statusCode: 200,
    body: null,

    status(code) {
      this.statusCode = code;
      return this;
    },

    json(value) {
      this.body = value;
      return this;
    },
  };
}

function validRequest() {
  return {
    auth: { uid: 'synthetic-firebase-uid' },
    prescriptionUpload: {
      patientId: '123e4567-e89b-42d3-a456-426614174000',
      buffer: Buffer.from('%PDF-1.4\n%%EOF'),
      mimeType: 'application/pdf',
      originalFilename: 'synthetic.pdf',
      prescriptionDate: null,
    },
  };
}

test('returns HTTP 201 and safe prescription metadata', async () => {
  let received = null;

  const controller = createPrescriptionUploadController({
    service: {
      async upload(input) {
        received = input;

        return {
          id: 'synthetic-prescription-id',
          mime_type: 'application/pdf',
        };
      },
    },
  });

  const req = validRequest();
  const res = mockResponse();

  await controller.upload(req, res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  assert.equal(
    res.body.data.id,
    'synthetic-prescription-id'
  );
  assert.equal(
    received.firebaseUid,
    'synthetic-firebase-uid'
  );
  assert.equal(
    received.upload,
    req.prescriptionUpload
  );
});

test('rejects missing authentication', async () => {
  let called = false;

  const controller = createPrescriptionUploadController({
    service: {
      async upload() {
        called = true;
      },
    },
  });

  const req = validRequest();
  delete req.auth;

  const res = mockResponse();

  await controller.upload(req, res);

  assert.equal(res.statusCode, 401);
  assert.equal(called, false);
});

test('rejects missing validated upload data', async () => {
  let called = false;

  const controller = createPrescriptionUploadController({
    service: {
      async upload() {
        called = true;
      },
    },
  });

  const req = validRequest();
  delete req.prescriptionUpload;

  const res = mockResponse();

  await controller.upload(req, res);

  assert.equal(res.statusCode, 400);
  assert.equal(called, false);
});

test('maps known upload errors to safe HTTP responses', async () => {
  const cases = [
    ['INVALID_UPLOAD', 400],
    ['ACCOUNT_NOT_SYNCHRONIZED', 409],
    ['PATIENT_NOT_FOUND', 404],
    ['PRESCRIPTION_UPLOAD_FAILED', 503],
    ['ORPHAN_CLEANUP_FAILED', 503],
  ];

  for (const [code, status] of cases) {
    const controller = createPrescriptionUploadController({
      service: {
        async upload() {
          throw new PrescriptionUploadError(code, status);
        },
      },
    });

    const res = mockResponse();

    await controller.upload(validRequest(), res);

    assert.equal(res.statusCode, status);
    assert.equal(res.body.success, false);
    assert.equal(
      JSON.stringify(res.body).includes('file_key'),
      false
    );
  }
});

test('sanitizes unexpected internal exceptions', async () => {
  const controller = createPrescriptionUploadController({
    service: {
      async upload() {
        throw new Error(
          'PRIVATE_STORAGE_PATH_AND_DATABASE_DETAILS'
        );
      },
    },
  });

  const res = mockResponse();

  await controller.upload(validRequest(), res);

  assert.equal(res.statusCode, 503);
  assert.equal(
    JSON.stringify(res.body).includes('PRIVATE_STORAGE'),
    false
  );
});

test('requires an upload service', () => {
  assert.throws(
    () => createPrescriptionUploadController(),
    /upload service is required/
  );
});
