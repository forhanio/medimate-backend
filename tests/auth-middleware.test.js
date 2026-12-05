const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  createRequireAuth,
} = require('../src/middleware/auth.middleware');

const createContext = (authorization) => {
  const req = {
    get: (name) =>
      name.toLowerCase() === 'authorization'
        ? authorization
        : undefined,
  };

  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  let nextCalled = false;
  let nextError = null;

  const next = (error) => {
    nextCalled = true;
    nextError = error || null;
  };

  return {
    req,
    res,
    next,
    get nextCalled() {
      return nextCalled;
    },
    get nextError() {
      return nextError;
    },
  };
};

describe('Firebase authentication middleware', () => {
  it('rejects missing Authorization header', async () => {
    const context = createContext(undefined);

    const middleware = createRequireAuth({
      verifyToken: async () => {
        throw new Error('Should not be called');
      },
    });

    await middleware(
      context.req,
      context.res,
      context.next
    );

    assert.equal(context.res.statusCode, 401);
    assert.equal(context.nextCalled, false);
  });

  it('rejects malformed Bearer header', async () => {
    const context = createContext('Basic abc123');

    const middleware = createRequireAuth({
      verifyToken: async () => {
        throw new Error('Should not be called');
      },
    });

    await middleware(
      context.req,
      context.res,
      context.next
    );

    assert.equal(context.res.statusCode, 401);
  });

  it('accepts verified Firebase user', async () => {
    const context = createContext('Bearer valid-token');

    const middleware = createRequireAuth({
      findAccountStatus: async () => null,
      verifyToken: async (token) => {
        assert.equal(token, 'valid-token');

        return {
          uid: 'firebase-user-123',
          email: 'verified@example.com',
          email_verified: true,
        };
      },
    });

    await middleware(
      context.req,
      context.res,
      context.next
    );

    assert.equal(context.nextCalled, true);
    assert.equal(context.nextError, null);
    assert.equal(context.req.auth.uid, 'firebase-user-123');
    assert.equal(context.req.auth.emailVerified, true);
  });

  it('rejects unverified email', async () => {
    const context = createContext('Bearer valid-token');

    const middleware = createRequireAuth({
      verifyToken: async () => ({
        uid: 'firebase-user-123',
        email_verified: false,
      }),
    });

    await middleware(
      context.req,
      context.res,
      context.next
    );

    assert.equal(context.res.statusCode, 403);
    assert.equal(context.nextCalled, false);
  });

  it('blocks a suspended account after Firebase token verification', async () => {
    const context = createContext('Bearer valid-token');
    let statusLookups = 0;
    const middleware = createRequireAuth({
      verifyToken: async () => ({
        uid: 'firebase-user-123',
        email_verified: true,
      }),
      findAccountStatus: async (uid) => {
        statusLookups += 1;
        assert.equal(uid, 'firebase-user-123');
        return 'SUSPENDED';
      },
    });

    await middleware(context.req, context.res, context.next);

    assert.equal(statusLookups, 1);
    assert.equal(context.res.statusCode, 403);
    assert.equal(context.res.body.message, 'Account access is suspended');
    assert.equal(context.nextCalled, false);
  });

  it('fails closed when account status cannot be checked', async () => {
    const context = createContext('Bearer valid-token');
    const middleware = createRequireAuth({
      verifyToken: async () => ({
        uid: 'firebase-user-123',
        email_verified: true,
      }),
      findAccountStatus: async () => {
        throw new Error('private database details');
      },
    });

    await middleware(context.req, context.res, context.next);

    assert.equal(context.nextError.status, 503);
    assert.equal(
      context.nextError.message,
      'Authentication service unavailable'
    );
  });

  it('rejects expired Firebase token', async () => {
    const context = createContext('Bearer expired-token');

    const middleware = createRequireAuth({
      verifyToken: async () => {
        const error = new Error('Expired');
        error.code = 'auth/id-token-expired';
        throw error;
      },
    });

    await middleware(
      context.req,
      context.res,
      context.next
    );

    assert.equal(context.res.statusCode, 401);
  });

  it('rejects revoked Firebase token', async () => {
    const context = createContext('Bearer revoked-token');

    const middleware = createRequireAuth({
      verifyToken: async () => {
        const error = new Error('Revoked');
        error.code = 'auth/id-token-revoked';
        throw error;
      },
    });

    await middleware(
      context.req,
      context.res,
      context.next
    );

    assert.equal(context.res.statusCode, 401);
  });

  it('rejects decoded token without UID', async () => {
    const context = createContext('Bearer invalid-token');

    const middleware = createRequireAuth({
      verifyToken: async () => ({
        email_verified: true,
      }),
    });

    await middleware(
      context.req,
      context.res,
      context.next
    );

    assert.equal(context.res.statusCode, 401);
  });

  it('passes unexpected SDK errors to error middleware', async () => {
    const context = createContext('Bearer token');

    const middleware = createRequireAuth({
      verifyToken: async () => {
        throw new Error('Internal Firebase SDK failure');
      },
    });

    await middleware(
      context.req,
      context.res,
      context.next
    );

    assert.equal(context.nextCalled, true);
    assert.equal(context.nextError.status, 503);
    assert.equal(
      context.nextError.message,
      'Authentication service unavailable'
    );
  });
});
