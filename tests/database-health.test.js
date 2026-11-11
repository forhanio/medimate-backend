'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');

const app = require('../src/app');
const { pool } = require('../src/config/database');

test('Database health API endpoints', async (t) => {
  const server = app.listen(0, '127.0.0.1');

  await once(server, 'listening');

  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });

    await pool.end();
  });

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  await t.test(
    'Healthy database returns HTTP 200',
    async (t) => {
      const queryMock = t.mock.method(
        pool,
        'query',
        async () => ({
          rows: [{ result: 1 }],
          rowCount: 1,
        })
      );

      const response = await fetch(
        `${baseUrl}/api/health/database`
      );

      const data = await response.json();

      assert.equal(response.status, 200);
      assert.equal(data.success, true);
      assert.equal(data.status, 'healthy');
      assert.equal(
        data.message,
        'PostgreSQL database is connected'
      );

      assert.equal(queryMock.mock.callCount(), 1);
      assert.equal(
        queryMock.mock.calls[0].arguments[0],
        'SELECT 1'
      );
    }
  );

  await t.test(
    'Unavailable database returns HTTP 503',
    async (t) => {
      const queryMock = t.mock.method(
        pool,
        'query',
        async () => {
          throw new Error(
            'INTERNAL_DATABASE_SECRET_TEST_ERROR'
          );
        }
      );

      const response = await fetch(
        `${baseUrl}/api/health/database`
      );

      const data = await response.json();

      assert.equal(response.status, 503);
      assert.equal(data.success, false);
      assert.equal(data.status, 'unhealthy');
      assert.equal(
        data.message,
        'Database is unavailable'
      );

      assert.equal(queryMock.mock.callCount(), 1);

      // Internal errors must never leak to clients.
      const responseText = JSON.stringify(data);

      assert.equal(
        responseText.includes(
          'INTERNAL_DATABASE_SECRET_TEST_ERROR'
        ),
        false
      );

      assert.equal(
        responseText.includes('DB_PASSWORD'),
        false
      );
    }
  );

  await t.test(
    'Existing API health endpoint remains available',
    async () => {
      const response = await fetch(
        `${baseUrl}/api/health`
      );

      const data = await response.json();

      assert.equal(response.status, 200);
      assert.equal(data.success, true);
      assert.equal(
        data.message,
        'MediMate API is running'
      );

      assert.ok(
        !Number.isNaN(Date.parse(data.timestamp))
      );
    }
  );
});
