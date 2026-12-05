'use strict';

const assert = require('node:assert/strict');

const DISPOSABLE_DATABASE_NAME = 'medimate_integration_test';
const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost']);

function getDisposableIntegrationDatabaseName(env = process.env) {
  const port = Number(env.DB_PORT);
  const isApprovedDisposableTarget =
    env.NODE_ENV === 'test' &&
    env.MEDIMATE_ALLOW_DISPOSABLE_DB_TESTS === 'true' &&
    env.DB_NAME === DISPOSABLE_DATABASE_NAME &&
    LOOPBACK_HOSTS.has(env.DB_HOST) &&
    Number.isInteger(port) &&
    port > 1024 &&
    port <= 65535 &&
    env.DB_USER === 'medimate_app' &&
    typeof env.DB_PASSWORD === 'string' &&
    env.DB_PASSWORD.length > 0;

  if (!isApprovedDisposableTarget) {
    throw new Error(
      'PostgreSQL integration tests require the explicitly enabled, loopback-only medimate_integration_test database and dedicated credentials'
    );
  }

  return DISPOSABLE_DATABASE_NAME;
}

async function assertCurrentDatabase(client, expectedDatabase) {
  const result = await client.query(
    'SELECT current_database() AS name'
  );
  assert.equal(
    result.rows[0]?.name,
    expectedDatabase,
    'PostgreSQL integration test connected to an unexpected database'
  );
}

module.exports = {
  assertCurrentDatabase,
  getDisposableIntegrationDatabaseName,
};
