'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const {
  createConfiguredPrescriptionStorage,
  checkPrescriptionStorageReady,
} = require('../src/config/prescription-storage');

test('validates an external private storage directory', async () => {
  const directory = await fs.mkdtemp(
    path.join(os.tmpdir(), 'medimate-config-test-')
  );

  try {
    await fs.chmod(directory, 0o700);

    const storage = await checkPrescriptionStorageReady({
      directory,
    });

    assert.equal(typeof storage.save, 'function');
    assert.equal(typeof storage.read, 'function');
    assert.equal(typeof storage.remove, 'function');
    assert.equal(typeof storage.ensureReady, 'function');

    const data = Buffer.from('synthetic-storage-test');
    const saved = await storage.save(data);

    assert.deepEqual(
      await storage.read(saved.key),
      data
    );

    await storage.remove(saved.key);
  } finally {
    await fs.rm(directory, {
      recursive: true,
      force: true,
    });
  }
});

test('rejects relative storage paths', () => {
  assert.throws(
    () => createConfiguredPrescriptionStorage({
      directory: './uploads',
    }),
    /absolute path/
  );
});

test('rejects storage inside the repository', () => {
  assert.throws(
    () => createConfiguredPrescriptionStorage({
      directory: path.join(process.cwd(), 'uploads'),
    }),
    /outside the repository/
  );
});

test('rejects broadly accessible directories', async () => {
  const directory = await fs.mkdtemp(
    path.join(os.tmpdir(), 'medimate-permissions-test-')
  );

  try {
    await fs.chmod(directory, 0o755);

    await assert.rejects(
      checkPrescriptionStorageReady({ directory }),
      /permissions are too broad/
    );
  } finally {
    await fs.rm(directory, {
      recursive: true,
      force: true,
    });
  }
});
