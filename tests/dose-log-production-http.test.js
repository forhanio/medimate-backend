'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../src/app');

const ID =
  '11111111-1111-4111-8111-111111111111';

const PATH =
  `/api/dose-schedules/${ID}/dose-logs`;

function request(server, method, path, {
  authorization,
  body,
} = {}) {
  return new Promise((resolve, reject) => {
    const address = server.address();

    const payload = body === undefined
      ? null
      : JSON.stringify(body);

    const headers = {};

    if (authorization !== undefined) {
      headers.Authorization = authorization;
    }

    if (payload !== null) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] =
        Buffer.byteLength(payload);
    }

    const req = http.request({
      hostname: '127.0.0.1',
      port: address.port,
      path,
      method,
      headers,
    }, res => {
      const chunks = [];

      res.on('data', chunk => chunks.push(chunk));

      res.on('end', () => {
        const raw = Buffer.concat(chunks)
          .toString('utf8');

        let data = null;

        try {
          data = JSON.parse(raw);
        } catch {
          data = raw;
        }

        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: data,
        });
      });
    });

    req.on('error', reject);

    req.setTimeout(5000, () => {
      req.destroy(
        new Error('HTTP test request timed out')
      );
    });

    if (payload !== null) {
      req.write(payload);
    }

    req.end();
  });
}

test('production Dose Log HTTP security', {
  timeout: 20000,
}, async t => {
  const server = http.createServer(app);

  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);

      server.listen(0, '127.0.0.1', () => {
        server.off('error', reject);
        resolve();
      });
    });

    await t.test(
      'unauthenticated POST returns 401',
      async () => {
        const response = await request(
          server,
          'POST',
          PATH,
          {
            body: {
              scheduled_for:
                '2030-01-15T02:00:00.000Z',
              status: 'TAKEN',
            },
          }
        );

        assert.equal(response.status, 401);

        assert.match(
          response.headers['cache-control'] || '',
          /no-store/i
        );
      }
    );

    await t.test(
      'unauthenticated GET returns 401',
      async () => {
        const response = await request(
          server,
          'GET',
          PATH
        );

        assert.equal(response.status, 401);

        assert.match(
          response.headers['cache-control'] || '',
          /no-store/i
        );
      }
    );

    await t.test(
      'malformed Bearer POST returns 401',
      async () => {
        const response = await request(
          server,
          'POST',
          PATH,
          {
            authorization: 'Bearer',
            body: {
              scheduled_for:
                '2030-01-15T02:00:00.000Z',
              status: 'MISSED',
            },
          }
        );

        assert.equal(response.status, 401);
      }
    );

    await t.test(
      'malformed Bearer GET returns 401',
      async () => {
        const response = await request(
          server,
          'GET',
          PATH,
          {
            authorization: 'invalid-token',
          }
        );

        assert.equal(response.status, 401);
      }
    );

    await t.test(
      'unknown routes remain unavailable',
      async () => {
        const response = await request(
          server,
          'GET',
          '/api/unknown-dose-log-endpoint'
        );

        assert.equal(response.status, 404);
      }
    );

  } finally {
    await new Promise((resolve, reject) => {
      server.close(error => {
        if (error) reject(error);
        else resolve();
      });

      server.closeAllConnections();
    });
  }
});
