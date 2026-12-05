'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const express = require('express');

const {
  createPatientRouter,
} = require('../src/routes/patient.routes');

const ownerId = randomUUID();
const patientId = randomUUID();

const samplePatient = {
  id: patientId,
  user_id: ownerId,
  display_name: 'Test Patient',
  relationship: 'SELF',
  timezone: 'Asia/Dhaka',
};

function fakeAuth(req, res, next) {
  if (req.get('authorization') !== 'Bearer valid-test-token') {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized',
    });
  }

  req.auth = {
    uid: 'verified-firebase-uid',
    email: 'test@example.invalid',
    emailVerified: true,
  };

  next();
}

function fakeRepository() {
  return {
    createPatient: async (userId, data) => ({
      ...samplePatient,
      ...data,
      user_id: userId,
    }),
    listPatientsByUserId: async () => [samplePatient],
    findPatientByIdForUser: async (id, userId) =>
      id === patientId && userId === ownerId
        ? samplePatient
        : null,
    updatePatientForUser: async (id, userId, data) =>
      id === patientId && userId === ownerId
        ? { ...samplePatient, ...data }
        : null,
    deleteFamilyPatientForUser: async (id, userId) =>
      id === patientId && userId === ownerId
        ? { id }
        : null,
  };
}

async function withServer(options, callback) {
  const app = express();
  app.use(express.json());
  app.use('/api/patients', createPatientRouter(options));

  const server = app.listen(0, '127.0.0.1');

  try {
    if (!server.listening) {
      await new Promise((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
      });
    }

    return await callback(
      `http://127.0.0.1:${server.address().port}`
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function options(overrides = {}) {
  return {
    authMiddleware: fakeAuth,
    findUser: async () => ({ id: ownerId }),
    repository: fakeRepository(),
    ...overrides,
  };
}

function request(baseUrl, path, method = 'GET', body, authorized = true) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(authorized
        ? { Authorization: 'Bearer valid-test-token' }
        : {}),
      ...(body !== undefined
        ? { 'Content-Type': 'application/json' }
        : {}),
    },
    ...(body !== undefined
      ? { body: JSON.stringify(body) }
      : {}),
  });
}

test('Protected patient profile API', async (t) => {
  await t.test('rejects unauthenticated requests', async () => {
    await withServer(options(), async (url) => {
      const response = await request(
        url, '/api/patients', 'GET', undefined, false
      );
      assert.equal(response.status, 401);
    });
  });

  await t.test('creates a patient for resolved owner', async () => {
    await withServer(options(), async (url) => {
      const response = await request(
        url,
        '/api/patients',
        'POST',
        {
          display_name: 'Test Patient',
          relationship: 'SELF',
        }
      );

      const body = await response.json();

      assert.equal(response.status, 201);
      assert.equal(body.data.user_id, ownerId);
    });
  });

  await t.test('rejects client-supplied user_id', async () => {
    await withServer(options(), async (url) => {
      const response = await request(
        url,
        '/api/patients',
        'POST',
        {
          display_name: 'Test Patient',
          relationship: 'SELF',
          user_id: randomUUID(),
        }
      );

      assert.equal(response.status, 422);
    });
  });

  await t.test('lists the owner patients', async () => {
    await withServer(options(), async (url) => {
      const response = await request(url, '/api/patients');
      const body = await response.json();

      assert.equal(response.status, 200);
      assert.equal(body.data.length, 1);
    });
  });

  await t.test('retrieves an owned patient', async () => {
    await withServer(options(), async (url) => {
      const response = await request(
        url, `/api/patients/${patientId}`
      );

      const body = await response.json();

      assert.equal(response.status, 200);
      assert.equal(body.data.id, patientId);
    });
  });

  await t.test('updates an owned patient', async () => {
    await withServer(options(), async (url) => {
      const response = await request(
        url,
        `/api/patients/${patientId}`,
        'PATCH',
        { display_name: 'Updated Patient' }
      );

      const body = await response.json();

      assert.equal(response.status, 200);
      assert.equal(body.data.display_name, 'Updated Patient');
    });
  });

  await t.test('deletes an owned family profile', async () => {
    const repo = fakeRepository();
    repo.deleteFamilyPatientForUser = async (id, userId) =>
      id === patientId && userId === ownerId ? { id } : null;

    await withServer(options({ repository: repo }), async (url) => {
      const response = await request(
        url,
        `/api/patients/${patientId}`,
        'DELETE'
      );
      const body = await response.json();

      assert.equal(response.status, 200);
      assert.equal(body.data.id, patientId);
    });
  });

  await t.test('protects linked family medical records from deletion', async () => {
    const repo = fakeRepository();
    repo.deleteFamilyPatientForUser = async () => {
      const error = new Error('Foreign key restrict');
      error.code = '23503';
      throw error;
    };

    await withServer(options({ repository: repo }), async (url) => {
      const response = await request(
        url,
        `/api/patients/${patientId}`,
        'DELETE'
      );
      const body = await response.json();

      assert.equal(response.status, 409);
      assert.match(body.message, /related medical records/);
    });
  });

  await t.test('returns 404 for inaccessible patient', async () => {
    await withServer(options(), async (url) => {
      const response = await request(
        url, `/api/patients/${randomUUID()}`
      );

      assert.equal(response.status, 404);
    });
  });

  await t.test('rejects an unsynchronized account', async () => {
    await withServer(
      options({ findUser: async () => null }),
      async (url) => {
        const response = await request(url, '/api/patients');
        assert.equal(response.status, 409);
      }
    );
  });

  await t.test('rejects duplicate SELF profile', async () => {
    const repo = fakeRepository();

    repo.createPatient = async () => {
      const error = new Error('Unique constraint');
      error.code = '23505';
      throw error;
    };

    await withServer(
      options({ repository: repo }),
      async (url) => {
        const response = await request(
          url,
          '/api/patients',
          'POST',
          {
            display_name: 'Duplicate Self',
            relationship: 'SELF',
          }
        );

        assert.equal(response.status, 409);
      }
    );
  });

  await t.test('does not leak database errors', async () => {
    const repo = fakeRepository();

    repo.listPatientsByUserId = async () => {
      throw new Error('PRIVATE_DATABASE_DETAILS');
    };

    await withServer(
      options({ repository: repo }),
      async (url) => {
        const response = await request(url, '/api/patients');
        const body = await response.text();

        assert.equal(response.status, 503);
        assert.doesNotMatch(body, /PRIVATE_DATABASE_DETAILS/);
      }
    );
  });
});
