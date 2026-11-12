'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const {
  createAuthRouter,
} = require('../src/routes/auth.routes');

async function withServer(options, callback) {
  const app = express();

  app.use(express.json());
  app.use('/api/auth', createAuthRouter(options));

  const server = app.listen(0, '127.0.0.1');

  try {
    await new Promise((resolve, reject) => {
      if (server.listening) return resolve();
      server.once('listening', resolve);
      server.once('error', reject);
    });

    const address = server.address();

    return await callback(
      `http://127.0.0.1:${address.port}`
    );
  } finally {
    await new Promise((resolve) => {
      server.close(resolve);
    });
  }
}

function fakeAuth(req, res, next) {
  if (req.get('authorization') !== 'Bearer valid-test-token') {
    return res.status(401).json({
      success: false,
      message: 'Authentication token is required',
    });
  }

  req.auth = {
    uid: 'firebase-user-123',
    email: 'verified@example.com',
    emailVerified: true,
  };

  return next();
}

test('POST /api/auth/sync', async (t) => {
  await t.test(
    'creates or retrieves authenticated user profile',
    async () => {
      let suppliedIdentity;

      await withServer({
        authMiddleware: fakeAuth,
        syncUser: async (identity) => {
          suppliedIdentity = identity;

          return {
            id: 'database-user-123',
            username: 'fb_generated',
            email: identity.email,
            is_verified: true,
          };
        },
      }, async (baseUrl) => {
        const response = await fetch(
          `${baseUrl}/api/auth/sync`,
          {
            method: 'POST',
            headers: {
              Authorization: 'Bearer valid-test-token',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              firebaseUid: 'attacker-controlled-uid',
            }),
          }
        );

        const result = await response.json();

        assert.equal(response.status, 200);
        assert.equal(result.success, true);
        assert.equal(result.data.id, 'database-user-123');

        assert.deepEqual(suppliedIdentity, {
          firebaseUid: 'firebase-user-123',
          email: 'verified@example.com',
        });
      });
    }
  );

  await t.test(
    'rejects missing authentication token',
    async () => {
      await withServer({
        authMiddleware: fakeAuth,
        syncUser: async () => {
          throw new Error('Must not be called');
        },
      }, async (baseUrl) => {
        const response = await fetch(
          `${baseUrl}/api/auth/sync`,
          { method: 'POST' }
        );

        assert.equal(response.status, 401);
      });
    }
  );

  await t.test(
    'returns HTTP 409 on unique conflict',
    async () => {
      await withServer({
        authMiddleware: fakeAuth,
        syncUser: async () => {
          const error = new Error('Duplicate email');
          error.code = '23505';
          throw error;
        },
      }, async (baseUrl) => {
        const response = await fetch(
          `${baseUrl}/api/auth/sync`,
          {
            method: 'POST',
            headers: {
              Authorization: 'Bearer valid-test-token',
            },
          }
        );

        const result = await response.json();

        assert.equal(response.status, 409);
        assert.equal(result.success, false);
        assert.equal(result.message, 'User profile conflict');
      });
    }
  );

  await t.test(
    'returns safe HTTP 503 on database errors',
    async () => {
      await withServer({
        authMiddleware: fakeAuth,
        syncUser: async () => {
          throw new Error('Internal database secret');
        },
      }, async (baseUrl) => {
        const response = await fetch(
          `${baseUrl}/api/auth/sync`,
          {
            method: 'POST',
            headers: {
              Authorization: 'Bearer valid-test-token',
            },
          }
        );

        const body = await response.text();

        assert.equal(response.status, 503);
        assert.doesNotMatch(body, /Internal database secret/);
      });
    }
  );
});
