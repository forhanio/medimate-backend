'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createPrescriptionUploadService,
  PrescriptionUploadError,
} = require('../src/services/prescription-upload.service');

const patientId = '123e4567-e89b-42d3-a456-426614174000';
const prescriptionId =
  '123e4567-e89b-42d3-a456-426614174001';
const fileKey = 'a'.repeat(32);

function makeUpload() {
  return {
    patientId,
    originalFilename: 'synthetic.pdf',
    mimeType: 'application/pdf',
    prescriptionDate: '2026-11-15',
    size: 12,
    buffer: Buffer.from('%PDF-1.4\n%%EOF'),
  };
}

function makeFixture() {
  const calls = [];

  const storage = {
    async save(buffer) {
      calls.push(['save', buffer.length]);
      return { key: fileKey, size: buffer.length };
    },

    async remove(key) {
      calls.push(['remove', key]);
    },
  };

  const dependencies = {
    storage,

    async findUser(uid) {
      calls.push(['user', uid]);
      return { id: 'owner-user-id' };
    },

    async findPatient(id, userId) {
      calls.push(['patient', id, userId]);
      return { id, user_id: userId };
    },

    async createPrescription(userId, data) {
      calls.push(['create', userId]);

      return {
        id: prescriptionId,
        ...data,
        file_size_bytes: String(data.file_size_bytes),
        created_at: '2026-11-15T00:00:00.000Z',
      };
    },
  };

  return { calls, dependencies };
}

async function run(service) {
  return service.upload({
    firebaseUid: 'firebase-qa-uid',
    upload: makeUpload(),
  });
}

test('creates owned prescription and hides file key', async () => {
  const { calls, dependencies } = makeFixture();
  const service = createPrescriptionUploadService(dependencies);

  const result = await run(service);

  assert.equal(result.id, prescriptionId);
  assert.equal(result.mime_type, 'application/pdf');
  assert.equal(Object.hasOwn(result, 'file_key'), false);

  assert.deepEqual(
    calls.map((item) => item[0]),
    ['user', 'patient', 'save', 'create']
  );
});

test('rejects unsynchronized accounts before file save', async () => {
  const { calls, dependencies } = makeFixture();

  dependencies.findUser = async () => null;

  const service = createPrescriptionUploadService(dependencies);

  await assert.rejects(
    run(service),
    (error) =>
      error instanceof PrescriptionUploadError &&
      error.statusCode === 409
  );

  assert.deepEqual(calls, []);
});

test('rejects unowned patient before file save', async () => {
  const { calls, dependencies } = makeFixture();

  dependencies.findPatient = async () => null;

  const service = createPrescriptionUploadService(dependencies);

  await assert.rejects(
    run(service),
    (error) =>
      error instanceof PrescriptionUploadError &&
      error.statusCode === 404
  );

  assert.deepEqual(
    calls.map((item) => item[0]),
    ['user']
  );
});

test('retains saved file after ambiguous DB failure', async () => {
  const { calls, dependencies } = makeFixture();

  dependencies.createPrescription = async () => {
    calls.push(['create']);

    // Simulates an INSERT that may have committed before
    // the application lost the database response.
    throw new Error('PRIVATE_SQL_ERROR');
  };

  const service = createPrescriptionUploadService(dependencies);

  await assert.rejects(
    run(service),
    (error) =>
      error instanceof PrescriptionUploadError &&
      error.code === 'PRESCRIPTION_UPLOAD_FAILED' &&
      error.statusCode === 503 &&
      !error.message.includes('PRIVATE_SQL_ERROR')
  );

  assert.deepEqual(
    calls.map((item) => item[0]),
    ['user', 'patient', 'save', 'create']
  );
});

test('cleans up when ownership changes before insert', async () => {
  const { calls, dependencies } = makeFixture();

  dependencies.createPrescription = async () => null;

  const service = createPrescriptionUploadService(dependencies);

  await assert.rejects(
    run(service),
    (error) =>
      error instanceof PrescriptionUploadError &&
      error.statusCode === 404
  );

  assert.equal(calls.at(-1)[0], 'remove');
});

test('reports cleanup failure without exposing file key', async () => {
  const { dependencies } = makeFixture();

  dependencies.createPrescription = async () => null;

  dependencies.storage.remove = async () => {
    throw new Error('PRIVATE_FILESYSTEM_PATH');
  };

  const service = createPrescriptionUploadService(dependencies);

  await assert.rejects(
    run(service),
    (error) =>
      error instanceof PrescriptionUploadError &&
      error.code === 'ORPHAN_CLEANUP_FAILED' &&
      error.statusCode === 503 &&
      !error.message.includes(fileKey) &&
      !error.message.includes('PRIVATE_FILESYSTEM_PATH')
  );
});

test('rejects invalid input without invoking dependencies', async () => {
  const { calls, dependencies } = makeFixture();
  const service = createPrescriptionUploadService(dependencies);

  await assert.rejects(
    service.upload({
      firebaseUid: '',
      upload: makeUpload(),
    }),
    (error) =>
      error instanceof PrescriptionUploadError &&
      error.statusCode === 400
  );

  assert.deepEqual(calls, []);
});

test('requires a storage adapter', () => {
  assert.throws(
    () => createPrescriptionUploadService(),
    /storage adapter is required/
  );
});

test('removes file when metadata validation fails before insert', async () => {
  const { calls, dependencies } = makeFixture();
  const service = createPrescriptionUploadService(dependencies);

  const upload = makeUpload();
  upload.originalFilename = '../invalid.pdf';

  await assert.rejects(
    service.upload({
      firebaseUid: 'firebase-qa-uid',
      upload,
    }),
    (error) =>
      error instanceof PrescriptionUploadError &&
      error.statusCode === 503
  );

  assert.deepEqual(
    calls.map((item) => item[0]),
    ['user', 'patient', 'save', 'remove']
  );
});
