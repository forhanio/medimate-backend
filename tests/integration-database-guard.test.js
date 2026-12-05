'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getDisposableIntegrationDatabaseName,
} = require('./helpers/integration-database');

const validConfig = {
  NODE_ENV: 'test',
  MEDIMATE_ALLOW_DISPOSABLE_DB_TESTS: 'true',
  DB_NAME: 'medimate_integration_test',
  DB_HOST: '127.0.0.1',
  DB_PORT: '54321',
  DB_USER: 'medimate_app',
  DB_PASSWORD: 'dedicated-test-password',
};

test('allows only explicitly enabled local disposable database config', () => {
  assert.equal(
    getDisposableIntegrationDatabaseName(validConfig),
    'medimate_integration_test'
  );
});

test('rejects existing database names and non-loopback hosts', () => {
  for (const overrides of [
    { DB_NAME: 'medimate_dev' },
    { DB_NAME: 'medimate_db' },
    { DB_NAME: 'medimate_staging' },
    { DB_HOST: 'db.example.com' },
    { MEDIMATE_ALLOW_DISPOSABLE_DB_TESTS: 'false' },
    { DB_PORT: '1024' },
    { DB_USER: 'postgres' },
    { DB_PASSWORD: '' },
    { NODE_ENV: 'production' },
  ]) {
    assert.throws(() =>
      getDisposableIntegrationDatabaseName({
        ...validConfig,
        ...overrides,
      })
    );
  }
});
