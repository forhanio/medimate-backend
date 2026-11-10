const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');

const app = require('../src/app');

test('MediMate API endpoints', async (t) => {
  const server = app.listen(0, '127.0.0.1');

  await once(server, 'listening');

  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  });

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  await t.test('GET /api/health returns 200', async () => {
    const response = await fetch(`${baseUrl}/api/health`);
    const data = await response.json();

    assert.equal(response.status, 200);
    assert.equal(data.success, true);
    assert.equal(data.message, 'MediMate API is running');

    assert.ok(
      !Number.isNaN(Date.parse(data.timestamp))
    );
  });

  await t.test('Unknown route returns 404', async () => {
    const response = await fetch(`${baseUrl}/api/unknown`);
    const data = await response.json();

    assert.equal(response.status, 404);
    assert.equal(data.success, false);
    assert.equal(data.message, 'Route not found');
  });
});
