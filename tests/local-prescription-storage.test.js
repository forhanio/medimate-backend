'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const {
  createLocalPrescriptionStorage,
  MAX_FILE_BYTES,
} = require('../src/storage/local-prescription-storage');

async function withStorage(callback) {
  const directory = await fs.mkdtemp(
    path.join(os.tmpdir(), 'medimate-prescription-test-')
  );

  try {
    const storage = createLocalPrescriptionStorage({
      directory,
    });

    await callback(storage, directory);
  } finally {
    await fs.rm(directory, {
      recursive: true,
      force: true,
    });
  }
}

test('stores and reads a private file', async () => {
  await withStorage(async (storage, directory) => {
    const content = Buffer.from('synthetic prescription test');

    const saved = await storage.save(content);

    assert.match(saved.key, /^[a-f0-9]{32}$/);
    assert.equal(saved.size, content.length);

    const loaded = await storage.read(saved.key);

    assert.deepEqual(loaded, content);

    const info = await fs.stat(
      path.join(directory, saved.key)
    );

    assert.equal(info.mode & 0o777, 0o600);
  });
});

test('generates unique storage keys', async () => {
  await withStorage(async (storage) => {
    const first = await storage.save(Buffer.from('first'));
    const second = await storage.save(Buffer.from('second'));

    assert.notEqual(first.key, second.key);
  });
});

test('rejects path traversal keys', async () => {
  await withStorage(async (storage) => {
    await assert.rejects(
      storage.read('../private-file'),
      /Invalid storage key/
    );

    await assert.rejects(
      storage.remove('/etc/passwd'),
      /Invalid storage key/
    );
  });
});

test('rejects empty and oversized files', async () => {
  await withStorage(async (storage) => {
    await assert.rejects(
      storage.save(Buffer.alloc(0)),
      /Invalid prescription file size/
    );

    await assert.rejects(
      storage.save(Buffer.alloc(MAX_FILE_BYTES + 1)),
      /Invalid prescription file size/
    );
  });
});

test('removes a stored file', async () => {
  await withStorage(async (storage) => {
    const saved = await storage.save(Buffer.from('test'));

    await storage.remove(saved.key);

    await assert.rejects(
      storage.read(saved.key),
      { code: 'ENOENT' }
    );
  });
});

test('rejects repository-internal storage paths', () => {
  assert.throws(
    () => createLocalPrescriptionStorage({
      directory: path.join(process.cwd(), 'uploads'),
    }),
    /outside the repository/
  );
});

test('rejects missing storage configuration', () => {
  assert.throws(
    () => createLocalPrescriptionStorage({
      directory: '',
    }),
    /absolute path/
  );
});
