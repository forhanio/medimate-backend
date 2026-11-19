'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const {
  createLocalPrescriptionStorage,
} = require('../src/storage/local-prescription-storage');

async function withFixture(callback) {
  const directory = await fs.mkdtemp(
    path.join(os.tmpdir(), 'medimate-storage-security-')
  );

  await fs.chmod(directory, 0o700);

  try {
    await callback(directory);
  } finally {
    await fs.rm(directory, {
      recursive: true,
      force: true,
    });
  }
}

test('rejects a symlinked storage root', async () => {
  await withFixture(async (directory) => {
    const realDirectory = path.join(directory, 'actual');
    const linkedDirectory = path.join(directory, 'linked');

    await fs.mkdir(realDirectory, { mode: 0o700 });
    await fs.symlink(realDirectory, linkedDirectory);

    const storage = createLocalPrescriptionStorage({
      directory: linkedDirectory,
    });

    await assert.rejects(
      storage.ensureReady(),
      /Symlinked prescription storage path/
    );
  });
});

test('rejects a symlinked parent directory', async () => {
  await withFixture(async (directory) => {
    const realParent = path.join(directory, 'real-parent');
    const linkedParent = path.join(directory, 'linked-parent');

    await fs.mkdir(realParent, { mode: 0o700 });

    await fs.mkdir(
      path.join(realParent, 'prescriptions'),
      { mode: 0o700 }
    );

    await fs.symlink(realParent, linkedParent);

    const storage = createLocalPrescriptionStorage({
      directory: path.join(
        linkedParent,
        'prescriptions'
      ),
    });

    await assert.rejects(
      storage.ensureReady(),
      /Symlinked prescription storage path/
    );
  });
});

test('rejects reading a symlinked file', async () => {
  await withFixture(async (directory) => {
    const storage = createLocalPrescriptionStorage({
      directory,
    });

    const key = 'a'.repeat(32);
    const external = path.join(
      os.tmpdir(),
      `medimate-security-target-${path.basename(directory)}`
    );

    await fs.writeFile(external, 'synthetic external data');

    try {
      await fs.symlink(
        external,
        path.join(directory, key)
      );

      await assert.rejects(
        storage.read(key),
        (error) =>
          error.code === 'ELOOP' ||
          error.code === 'EINVAL' ||
          /Unsafe/.test(error.message)
      );

      assert.equal(
        await fs.readFile(external, 'utf8'),
        'synthetic external data'
      );
    } finally {
      await fs.rm(external, { force: true });
    }
  });
});

test('rejects removing a symlinked file', async () => {
  await withFixture(async (directory) => {
    const storage = createLocalPrescriptionStorage({
      directory,
    });

    const key = 'b'.repeat(32);
    const destination = path.join(directory, 'synthetic.txt');

    await fs.writeFile(destination, 'keep this file');
    await fs.symlink(
      destination,
      path.join(directory, key)
    );

    await assert.rejects(
      storage.remove(key),
      /Unsafe prescription file removal/
    );

    assert.equal(
      await fs.readFile(destination, 'utf8'),
      'keep this file'
    );
  });
});

test('rejects removing unexpected directories', async () => {
  await withFixture(async (directory) => {
    const storage = createLocalPrescriptionStorage({
      directory,
    });

    const key = 'c'.repeat(32);
    const nestedDirectory = path.join(directory, key);

    await fs.mkdir(nestedDirectory);

    await assert.rejects(
      storage.remove(key),
      /Unsafe prescription file removal/
    );

    assert.equal(
      (await fs.stat(nestedDirectory)).isDirectory(),
      true
    );
  });
});

test('preserves privacy permissions on saved files', async () => {
  await withFixture(async (directory) => {
    const storage = createLocalPrescriptionStorage({
      directory,
    });

    const original = Buffer.from('synthetic security data');

    const saved = await storage.save(original);

    const info = await fs.stat(
      path.join(directory, saved.key)
    );

    assert.equal(info.mode & 0o777, 0o600);
    assert.deepEqual(await storage.read(saved.key), original);

    await storage.remove(saved.key);

    assert.deepEqual(await fs.readdir(directory), []);
  });
});
