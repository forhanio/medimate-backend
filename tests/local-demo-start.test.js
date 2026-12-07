'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateLocalDemoEnvironment } = require('../scripts/start-local-demo');

function localDemoFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'medimate-local-demo-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const credentialPath = path.join(root, 'adc.json');
  fs.writeFileSync(credentialPath, JSON.stringify({
    type: 'authorized_user',
    project_id: 'medimate-dev-forhan',
  }), { mode: 0o600 });

  return {
    root,
    credentialPath,
    env: {
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: '5000',
      DB_HOST: '127.0.0.1',
      DB_PORT: '5432',
      DB_NAME: 'medimate_dev',
      DB_USER: 'medimate_app',
      DB_PASSWORD: 'test-only-password',
      FIREBASE_PROJECT_ID: 'medimate-dev-forhan',
      GOOGLE_APPLICATION_CREDENTIALS: credentialPath,
      PRESCRIPTION_STORAGE_DIR: path.join(root, 'private-prescriptions'),
      ENABLE_PRESCRIPTION_UPLOAD: 'false',
      ENABLE_LOCAL_PRESCRIPTION_UPLOAD: 'false',
    },
  };
}

test('accepts only a loopback development configuration with matching Firebase ADC', (t) => {
  const fixture = localDemoFixture(t);
  assert.deepEqual(
    validateLocalDemoEnvironment(fixture.env, {
      workspaceRoot: path.join(fixture.root, 'workspace'),
    }),
    { host: '127.0.0.1', port: 5000, databasePort: 5432 },
  );
});

test('rejects staging, production, and non-loopback targets', (t) => {
  const fixture = localDemoFixture(t);
  for (const [key, value] of [
    ['DB_NAME', 'medimate_staging'],
    ['NODE_ENV', 'production'],
    ['HOST', '0.0.0.0'],
    ['DB_HOST', 'db.example.invalid'],
    ['FIREBASE_PROJECT_ID', 'medimate-staging-forhan'],
    ['PRESCRIPTION_STORAGE_DRIVER', 'supabase'],
  ]) {
    assert.throws(
      () => validateLocalDemoEnvironment(
        { ...fixture.env, [key]: value },
        { workspaceRoot: path.join(fixture.root, 'workspace') },
      ),
      /local demo|development|loopback|NODE_ENV|bind/i,
      `${key}=${value} must be rejected`,
    );
  }
});

test('rejects enabled prescription uploads and workspace storage paths', (t) => {
  const fixture = localDemoFixture(t);
  assert.throws(
    () => validateLocalDemoEnvironment(
      { ...fixture.env, ENABLE_LOCAL_PRESCRIPTION_UPLOAD: 'true' },
      { workspaceRoot: path.join(fixture.root, 'workspace') },
    ),
    /uploads must remain disabled/,
  );
  assert.throws(
    () => validateLocalDemoEnvironment(
      {
        ...fixture.env,
        PRESCRIPTION_STORAGE_DIR: path.join(
          fixture.root,
          'workspace',
          'medimate_backend',
          'storage',
        ),
      },
      { workspaceRoot: path.join(fixture.root, 'workspace') },
    ),
    /outside the workspace/,
  );
});

test('does not disclose or accept missing database and Firebase credentials', (t) => {
  const fixture = localDemoFixture(t);
  const options = { workspaceRoot: path.join(fixture.root, 'workspace') };
  assert.throws(
    () => validateLocalDemoEnvironment(
      { ...fixture.env, DB_PASSWORD: '' },
      options,
    ),
    /DB_PASSWORD is required/,
  );
  assert.throws(
    () => validateLocalDemoEnvironment(
      { ...fixture.env, GOOGLE_APPLICATION_CREDENTIALS: path.join(fixture.root, 'missing.json') },
      options,
    ),
    /Application Default Credentials are unavailable/,
  );

  const publicCredential = path.join(fixture.root, 'public-adc.json');
  fs.writeFileSync(publicCredential, JSON.stringify({
    type: 'authorized_user',
    project_id: 'medimate-dev-forhan',
  }), { mode: 0o644 });
  fs.chmodSync(publicCredential, 0o644);
  assert.throws(
    () => validateLocalDemoEnvironment(
      { ...fixture.env, GOOGLE_APPLICATION_CREDENTIALS: publicCredential },
      options,
    ),
    /Application Default Credentials are unavailable/,
  );
});

test('rejects a local environment file with group or world permissions', (t) => {
  const fixture = localDemoFixture(t);
  const backendRoot = path.join(fixture.root, 'backend');
  fs.mkdirSync(backendRoot);
  fs.writeFileSync(path.join(backendRoot, '.env'), 'DB_PASSWORD=test', {
    mode: 0o644,
  });
  fs.chmodSync(path.join(backendRoot, '.env'), 0o644);
  assert.throws(
    () => validateLocalDemoEnvironment(fixture.env, {
      workspaceRoot: path.join(fixture.root, 'workspace'),
      backendRoot,
    }),
    /private user-owned regular file/,
  );
});
