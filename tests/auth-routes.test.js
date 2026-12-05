const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const {
  createAuthRouter,
} = require('../src/routes/auth.routes');

const {
  createRequireAuth,
} = require('../src/middleware/auth.middleware');

const errorHandler = require('../src/middleware/error.middleware');

const requestAuth = async ({
  authorization,
  verifyToken,
}) => {
  const app = express();

  app.use(
    '/api/auth',
    createAuthRouter({
      authMiddleware: createRequireAuth({
        verifyToken,
        findAccountStatus: async () => null,
      }),
    })
  );

  app.use(errorHandler);

  const server = app.listen(0, '127.0.0.1');

  try {
    await new Promise((resolve, reject) => {
      if (server.listening) {
        resolve();
        return;
      }
      server.once('listening', resolve);
      server.once('error', reject);
    });

    const { port } = server.address();

    const headers = {};

    if (authorization !== undefined) {
      headers.authorization = authorization;
    }

    const response = await fetch(
      `http://127.0.0.1:${port}/api/auth/me`,
      { headers }
    );

    return {
      status: response.status,
      body: await response.json(),
    };
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) =>
        error ? reject(error) : resolve()
      );
    });
  }
};

describe('Protected authentication API', () => {
  it('returns verified user profile', async () => {
    const result = await requestAuth({
      authorization: 'Bearer valid-token',
      verifyToken: async (token) => {
        assert.equal(token, 'valid-token');

        return {
          uid: 'firebase-user-123',
          email: 'verified@example.com',
          email_verified: true,
        };
      },
    });

    assert.equal(result.status, 200);
    assert.deepEqual(result.body, {
      success: true,
      data: {
        uid: 'firebase-user-123',
        email: 'verified@example.com',
        emailVerified: true,
      },
    });
  });

  it('rejects missing token', async () => {
    const result = await requestAuth({
      verifyToken: async () => {
        throw new Error('Should not be called');
      },
    });

    assert.equal(result.status, 401);
    assert.equal(result.body.success, false);
  });

  it('rejects malformed Authorization header', async () => {
    const result = await requestAuth({
      authorization: 'Basic token',
      verifyToken: async () => {
        throw new Error('Should not be called');
      },
    });

    assert.equal(result.status, 401);
  });

  it('rejects unverified Firebase user', async () => {
    const result = await requestAuth({
      authorization: 'Bearer valid-token',
      verifyToken: async () => ({
        uid: 'unverified-user',
        email: 'user@example.com',
        email_verified: false,
      }),
    });

    assert.equal(result.status, 403);
    assert.equal(
      result.body.message,
      'Email verification required'
    );
  });

  it('rejects expired Firebase token', async () => {
    const result = await requestAuth({
      authorization: 'Bearer expired-token',
      verifyToken: async () => {
        const error = new Error('Token expired');
        error.code = 'auth/id-token-expired';
        throw error;
      },
    });

    assert.equal(result.status, 401);
  });

  it('handles Firebase service errors safely', async () => {
    const result = await requestAuth({
      authorization: 'Bearer token',
      verifyToken: async () => {
        throw new Error('Private internal SDK error');
      },
    });

    assert.equal(result.status, 503);
    assert.equal(
      result.body.message,
      'Authentication service unavailable'
    );

    assert.equal(
      JSON.stringify(result.body).includes(
        'Private internal SDK error'
      ),
      false
    );
  });
});
