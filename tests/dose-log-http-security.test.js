'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');

/**
 * Minimal HTTP test client using Node.js built-ins.
 * No external testing dependency required.
 */
function request(app) {
  function send(method, path, body) {
    return new Promise((resolve, reject) => {
      const server = http.createServer(app);

      server.listen(0, '127.0.0.1', () => {
        const address = server.address();

        const payload = body === undefined
          ? null
          : JSON.stringify(body);

        const req = http.request({
          hostname: '127.0.0.1',
          port: address.port,
          path,
          method,
          headers: payload === null ? {} : {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload),
          },
        }, (res) => {
          const chunks = [];

          res.on('data', (chunk) => chunks.push(chunk));

          res.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf8');

            let parsed;

            try {
              parsed = JSON.parse(raw);
            } catch {
              parsed = {};
            }

            server.close(() => {
              resolve({
                status: res.statusCode,
                body: parsed,
                headers: res.headers,
              });
            });
          });
        });

        req.on('error', (error) => {
          server.close(() => reject(error));
        });

        if (payload !== null) {
          req.write(payload);
        }

        req.end();
      });

      server.on('error', reject);
    });
  }

  return {
    get(path) {
      return send('GET', path);
    },

    post(path) {
      return {
        send(body) {
          return send('POST', path, body);
        },
      };
    },
  };
}


const {
  createDoseLogRouter,
} = require('../src/routes/dose-log.routes');

const ID = '11111111-1111-4111-8111-111111111111';
const OCCURRENCE = '2030-01-15T02:00:00.000Z';

function createApp({
  authenticated = true,
  synchronized = true,
  owned = true,
  writeKind = 'CREATED',
  databaseError = null,
} = {}) {
  const calls = {
    write: [],
    list: [],
  };

  const app = express();
  app.use(express.json());

  const authMiddleware = (req, res, next) => {
    if (!authenticated) {
      return res.status(401).json({
        success: false,
      });
    }

    req.auth = { uid: 'firebase-test-user' };
    next();
  };

  const findUser = async () =>
    synchronized ? { id: 'database-user' } : null;

  const reads = {
    async findOwnedDoseSchedule() {
      return owned ? { id: ID, is_active: false } : null;
    },

    async listDoseLogsForUser(...args) {
      calls.list.push(args);
      return [{
        id: 'log-1',
        status: 'TAKEN',
        scheduled_for: OCCURRENCE,
      }];
    },
  };

  const writes = {
    async recordDoseOutcomeForUser(...args) {
      calls.write.push(args);

      if (databaseError) throw databaseError;

      return {
        kind: writeKind,
        data: {
          id: 'log-1',
          status: args[3],
          scheduled_for: args[2],
        },
      };
    },
  };

  app.use(
    '/api/dose-schedules',
    createDoseLogRouter({
      authMiddleware,
      findUser,
      reads,
      writes,
    })
  );

  return { app, calls };
}

const endpoint =
  `/api/dose-schedules/${ID}/dose-logs`;

const payload = {
  scheduled_for: OCCURRENCE,
  status: 'TAKEN',
};

test('owner records a valid dose', async () => {
  const { app, calls } = createApp();

  const response = await request(app)
    .post(endpoint)
    .send(payload);

  assert.equal(response.status, 201);
  assert.equal(response.body.success, true);

  assert.deepEqual(calls.write[0], [
    ID,
    'database-user',
    OCCURRENCE,
    'TAKEN',
  ]);

  assert.match(
    response.headers['cache-control'],
    /no-store/
  );
});

test('unauthenticated POST is rejected', async () => {
  const { app, calls } = createApp({
    authenticated: false,
  });

  const response = await request(app)
    .post(endpoint)
    .send(payload);

  assert.equal(response.status, 401);
  assert.equal(calls.write.length, 0);
});

test('unsynchronized account is rejected', async () => {
  const { app, calls } = createApp({
    synchronized: false,
  });

  const response = await request(app)
    .post(endpoint)
    .send(payload);

  assert.equal(response.status, 409);
  assert.equal(calls.write.length, 0);
});

test('invalid schedule ID returns 400', async () => {
  const { app } = createApp();

  const response = await request(app)
    .post('/api/dose-schedules/invalid/dose-logs')
    .send(payload);

  assert.equal(response.status, 400);
});

test('PENDING status is rejected', async () => {
  const { app, calls } = createApp();

  const response = await request(app)
    .post(endpoint)
    .send({ ...payload, status: 'PENDING' });

  assert.equal(response.status, 422);
  assert.equal(calls.write.length, 0);
});

test('client-supplied taken_at is rejected', async () => {
  const { app, calls } = createApp();

  const response = await request(app)
    .post(endpoint)
    .send({
      ...payload,
      taken_at: OCCURRENCE,
    });

  assert.equal(response.status, 422);
  assert.equal(calls.write.length, 0);
});

test('ownership fields are rejected', async () => {
  const { app, calls } = createApp();

  const response = await request(app)
    .post(endpoint)
    .send({
      ...payload,
      user_id: 'spoofed-user',
    });

  assert.equal(response.status, 422);
  assert.equal(calls.write.length, 0);
});

test('duplicate occurrence returns 409', async () => {
  const { app } = createApp({
    writeKind: 'DUPLICATE',
  });

  const response = await request(app)
    .post(endpoint)
    .send(payload);

  assert.equal(response.status, 409);
});

test('inaccessible schedule returns 404 on POST', async () => {
  const { app } = createApp({
    writeKind: 'NOT_FOUND',
  });

  const response = await request(app)
    .post(endpoint)
    .send(payload);

  assert.equal(response.status, 404);
});

test('invalid occurrence returns 422', async () => {
  const { app } = createApp({
    writeKind: 'INVALID_OCCURRENCE',
  });

  const response = await request(app)
    .post(endpoint)
    .send(payload);

  assert.equal(response.status, 422);
});

test('owner reads dose history', async () => {
  const { app, calls } = createApp();

  const response = await request(app).get(endpoint);

  assert.equal(response.status, 200);
  assert.equal(response.body.data.length, 1);

  assert.deepEqual(calls.list[0], [
    ID,
    'database-user',
  ]);
});

test('unauthenticated GET returns 401', async () => {
  const { app } = createApp({
    authenticated: false,
  });

  const response = await request(app).get(endpoint);

  assert.equal(response.status, 401);
});

test('non-owner GET returns 404', async () => {
  const { app, calls } = createApp({
    owned: false,
  });

  const response = await request(app).get(endpoint);

  assert.equal(response.status, 404);
  assert.equal(calls.list.length, 0);
});

test('unknown query parameters are rejected', async () => {
  const { app } = createApp();

  const response = await request(app)
    .get(`${endpoint}?user_id=spoofed`);

  assert.equal(response.status, 400);
});

test('database errors are sanitized', async () => {
  const { app } = createApp({
    databaseError: new Error('private database detail'),
  });

  const response = await request(app)
    .post(endpoint)
    .send(payload);

  assert.equal(response.status, 503);
  assert.doesNotMatch(
    JSON.stringify(response.body),
    /private database detail/
  );
});

test('database unique conflicts return 409', async () => {
  const error = new Error('unique constraint');
  error.code = '23505';

  const { app } = createApp({
    databaseError: error,
  });

  const response = await request(app)
    .post(endpoint)
    .send(payload);

  assert.equal(response.status, 409);
});
