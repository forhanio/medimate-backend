'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const { getDatabaseSslOptions } = require('../src/config/database-ssl');

test('local development preserves disabled TLS by default', () => {
  assert.equal(
    getDatabaseSslOptions({
      nodeEnv: 'development',
      mode: '',
    }),
    false
  );
});

test('production requires certificate-validated TLS by default', () => {
  assert.deepEqual(
    getDatabaseSslOptions({
      nodeEnv: 'production',
      mode: '',
    }),
    { rejectUnauthorized: true }
  );
});

test('production refuses an explicit TLS downgrade', () => {
  assert.throws(
    () =>
      getDatabaseSslOptions({
        nodeEnv: 'production',
        mode: 'disable',
      }),
    /Production PostgreSQL connections require verified TLS/
  );
});

test('staging can explicitly validate TLS with a private CA', (t) => {
  const caCertificate = Buffer.from('synthetic test CA');
  const caPath = path.join(
    os.tmpdir(),
    `medimate-db-ca-${randomUUID()}.pem`
  );
  fs.writeFileSync(caPath, caCertificate);
  t.after(() => fs.unlinkSync(caPath));

  assert.deepEqual(
    getDatabaseSslOptions({
      nodeEnv: 'staging',
      mode: 'verify-full',
      caPath,
    }),
    {
      rejectUnauthorized: true,
      ca: caCertificate,
    }
  );
});

test('database TLS configuration rejects invalid modes and relative CA paths', () => {
  assert.throws(
    () =>
      getDatabaseSslOptions({
        nodeEnv: 'staging',
        mode: 'require',
      }),
    /DB_SSL_MODE/
  );

  assert.throws(
    () =>
      getDatabaseSslOptions({
        nodeEnv: 'staging',
        mode: 'verify-full',
        caPath: 'postgres-ca.pem',
      }),
    /DB_SSL_CA must be an absolute file path/
  );
});
