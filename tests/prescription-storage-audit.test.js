'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const {
  auditPrescriptionStorage,
} = require('../src/services/prescription-storage-audit.service');

const KEY_A = 'a'.repeat(32);
const KEY_B = 'b'.repeat(32);
const KEY_C = 'c'.repeat(32);

async function withFixture(callback) {
  const directory = await fs.mkdtemp(
    path.join(os.tmpdir(), 'medimate-audit-test-')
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

function fakeDb(keys) {
  return {
    async query(sql) {
      assert.equal(
        sql,
        'SELECT file_key FROM public.prescriptions'
      );

      return {
        rows: keys.map((file_key) => ({ file_key })),
      };
    },
  };
}

test('reports matching references without modifying files', async () => {
  await withFixture(async (directory) => {
    const filename = path.join(directory, KEY_A);
    const content = Buffer.from('synthetic audit file');

    await fs.writeFile(filename, content);

    const before = await fs.stat(filename);

    const result = await auditPrescriptionStorage({
      directory,
      db: fakeDb([KEY_A]),
    });

    const after = await fs.stat(filename);

    assert.equal(result.matched, 1);
    assert.equal(result.missingFiles, 0);
    assert.equal(result.orphanCandidates, 0);
    assert.equal(before.size, after.size);
    assert.deepEqual(await fs.readFile(filename), content);
  });
});

test('reports missing and orphan candidates', async () => {
  await withFixture(async (directory) => {
    await fs.writeFile(
      path.join(directory, KEY_B),
      Buffer.from('synthetic orphan')
    );

    const result = await auditPrescriptionStorage({
      directory,
      db: fakeDb([KEY_A]),
    });

    assert.equal(result.matched, 0);
    assert.equal(result.missingFiles, 1);
    assert.equal(result.orphanCandidates, 1);

    // The orphan candidate is intentionally retained.
    assert.deepEqual(
      await fs.readFile(path.join(directory, KEY_B)),
      Buffer.from('synthetic orphan')
    );
  });
});

test('detects duplicate database references', async () => {
  await withFixture(async (directory) => {
    await fs.writeFile(
      path.join(directory, KEY_C),
      Buffer.from('synthetic document')
    );

    const result = await auditPrescriptionStorage({
      directory,
      db: fakeDb([KEY_C, KEY_C]),
    });

    assert.equal(result.totalDatabaseRows, 2);
    assert.equal(result.uniqueValidReferences, 1);
    assert.equal(result.duplicateReferences, 1);
    assert.equal(result.matched, 1);
  });
});

test('reports unsafe storage entries without following them', async () => {
  await withFixture(async (directory) => {
    await fs.symlink(
      path.join(directory, 'missing-target'),
      path.join(directory, KEY_A)
    );

    await fs.writeFile(
      path.join(directory, 'unexpected.txt'),
      'synthetic'
    );

    const result = await auditPrescriptionStorage({
      directory,
      db: fakeDb([KEY_A]),
    });

    assert.equal(result.missingFiles, 1);
    assert.equal(result.unexpectedEntries, 2);
  });
});

test('reports invalid database storage keys', async () => {
  await withFixture(async (directory) => {
    const result = await auditPrescriptionStorage({
      directory,
      db: fakeDb(['../unsafe', null]),
    });

    assert.equal(result.totalDatabaseRows, 2);
    assert.equal(result.invalidDatabaseKeys, 2);
    assert.equal(result.uniqueValidReferences, 0);
  });
});

test('rejects unsafe directory permissions', async () => {
  await withFixture(async (directory) => {
    await fs.chmod(directory, 0o755);

    await assert.rejects(
      auditPrescriptionStorage({
        directory,
        db: fakeDb([]),
      }),
      /Unsafe audit storage directory/
    );
  });
});

test('fails safely when the database is unavailable', async () => {
  await withFixture(async (directory) => {
    await assert.rejects(
      auditPrescriptionStorage({
        directory,
        db: {
          async query() {
            throw new Error('Synthetic database outage');
          },
        },
      }),
      /Synthetic database outage/
    );
  });
});

test('rejects invalid directory configuration', async () => {
  await assert.rejects(
    auditPrescriptionStorage({
      directory: './relative-storage',
      db: fakeDb([]),
    }),
    /Invalid audit storage configuration/
  );
});
