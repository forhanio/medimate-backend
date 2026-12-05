'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');

const {
  createCorsOriginPolicy,
  parseAllowedOrigins,
} = require('../src/config/cors');

function isAllowed(policy, origin) {
  return new Promise((resolve, reject) => {
    policy(origin, (error, allowed) => {
      if (error) {
        reject(error);
      } else {
        resolve(allowed);
      }
    });
  });
}

test('production CORS allows only configured exact origins', async () => {
  const policy = createCorsOriginPolicy({
    nodeEnv: 'production',
    allowedOrigins: 'https://app.example.com,https://admin.example.com',
  });

  assert.equal(await isAllowed(policy, 'https://app.example.com'), true);
  assert.equal(await isAllowed(policy, 'https://other.example.com'), false);
});

test('production CORS denies browser origins when no allowlist is configured', async () => {
  const policy = createCorsOriginPolicy({
    nodeEnv: 'production',
    allowedOrigins: '',
  });

  assert.equal(await isAllowed(policy, 'https://app.example.com'), false);
  assert.equal(await isAllowed(policy, undefined), false);
});

test('non-development CORS denies browser origins without an allowlist', async () => {
  for (const nodeEnv of ['test', 'staging']) {
    const policy = createCorsOriginPolicy({
      nodeEnv,
      allowedOrigins: '',
    });

    assert.equal(
      await isAllowed(policy, 'https://app.example.com'),
      false
    );
  }
});

test('development CORS retains permissive behavior when no allowlist is configured', async () => {
  const policy = createCorsOriginPolicy({
    nodeEnv: 'development',
    allowedOrigins: '',
  });

  assert.equal(await isAllowed(policy, 'http://localhost:3000'), true);
});

test('CORS configuration rejects non-origin URLs and empty entries', () => {
  for (const value of [
    'https://example.com/path',
    'https://example.com,',
    'file://example.com',
  ]) {
    assert.throws(
      () => parseAllowedOrigins(value),
      /CORS_ALLOWED_ORIGINS/
    );
  }
});

test('Express API reflects only a configured production CORS origin', async (t) => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousOrigins = process.env.CORS_ALLOWED_ORIGINS;
  const previousDbSslMode = process.env.DB_SSL_MODE;
  process.env.NODE_ENV = 'production';
  process.env.CORS_ALLOWED_ORIGINS = 'https://app.example.com';
  process.env.DB_SSL_MODE = 'verify-full';

  const app = require('../src/app');
  const server = app.listen(0, '127.0.0.1');

  try {
    await once(server, 'listening');
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const allowed = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://app.example.com' },
    });
    const denied = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://other.example.com' },
    });

    assert.equal(
      allowed.headers.get('access-control-allow-origin'),
      'https://app.example.com'
    );
    assert.equal(
      denied.headers.get('access-control-allow-origin'),
      null
    );
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });

    if (previousNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = previousNodeEnv;
    }

    if (previousOrigins === undefined) {
      delete process.env.CORS_ALLOWED_ORIGINS;
    } else {
      process.env.CORS_ALLOWED_ORIGINS = previousOrigins;
    }

    if (previousDbSslMode === undefined) {
      delete process.env.DB_SSL_MODE;
    } else {
      process.env.DB_SSL_MODE = previousDbSslMode;
    }
  }
});
