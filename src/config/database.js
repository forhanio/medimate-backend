'use strict';

require('dotenv').config({ quiet: true });

const { Pool } = require('pg');
const { getDatabaseSslOptions } = require('./database-ssl');

function requiredEnv(name) {
  const value = process.env[name];

  if (!value || !value.trim()) {
    throw new Error(`Missing environment variable: ${name}`);
  }

  return value;
}

function positiveInteger(name, fallback) {
  const rawValue = process.env[name];

  if (rawValue === undefined || rawValue === '') {
    return fallback;
  }

  const value = Number(rawValue);

  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`Invalid positive integer: ${name}`);
  }

  return value;
}

function createDatabasePool() {
  return new Pool({
    host: requiredEnv('DB_HOST'),
    port: positiveInteger('DB_PORT', 5432),
    database: requiredEnv('DB_NAME'),
    user: requiredEnv('DB_USER'),
    password: requiredEnv('DB_PASSWORD'),

    max: positiveInteger('DB_POOL_MAX', 10),
    idleTimeoutMillis: positiveInteger(
      'DB_IDLE_TIMEOUT_MS',
      30000
    ),
    connectionTimeoutMillis: positiveInteger(
      'DB_CONNECTION_TIMEOUT_MS',
      5000
    ),

    ssl: getDatabaseSslOptions(),
    application_name: 'medimate_backend'
  });
}

const pool = createDatabasePool();

// Handle unexpected errors on idle clients.
pool.on('error', () => {
  console.error(
    'PostgreSQL pool encountered an unexpected idle client error.'
  );
});

module.exports = {
  pool,
  createDatabasePool
};
