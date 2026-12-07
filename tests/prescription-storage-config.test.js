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

test('requires an explicit durable driver when staging or production enables uploads', () => {
  for (const NODE_ENV of ['staging', 'production']) {
    assert.throws(() => createConfiguredPrescriptionStorage({
      directory: '/tmp/medimate-prescriptions',
      env: { NODE_ENV, ENABLE_PRESCRIPTION_UPLOAD: 'true' },
    }), /configured explicitly/);
  }
});

test('blocks writes if the Supabase bucket is public and still resolves legacy files', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'medimate-legacy-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const legacy = createConfiguredPrescriptionStorage({ env: {}, directory });
  const pdf = Buffer.from('%PDF-1.4\n%%EOF');
  const { key } = await legacy.save(pdf);
  const storage = createConfiguredPrescriptionStorage({
    directory,
    env: {
      PRESCRIPTION_STORAGE_DRIVER: 'supabase',
      SUPABASE_STORAGE_URL: 'https://medimate-test.supabase.co',
      SUPABASE_STORAGE_BUCKET: 'prescriptions',
      SUPABASE_STORAGE_SECRET_KEY: 'sb_secret_synthetic',
    },
    fetchImpl: async (url, request) => {
      assert.equal(request.method, 'GET');
      assert.ok(url.endsWith('/bucket/prescriptions'));
      return Response.json({ id: 'prescriptions', public: true });
    },
  });
  await assert.rejects(storage.ensureReady(), /bucket must be private/);
  await assert.rejects(storage.save(pdf, 'application/pdf'), /bucket must be private/);
  assert.deepEqual(await storage.read(key), pdf);
  await storage.remove(key);
  await assert.rejects(storage.read(key), { code: 'ENOENT' });
});
