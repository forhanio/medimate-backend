'use strict';

const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const express = require('express');
const { pool } = require('../src/config/database');
const { createPharmacyRouter } = require('../src/routes/pharmacy.routes');
const { createChangeEvents } = require('../src/services/change-events');
const pharmacy = require('../src/repositories/pharmacy.repository');
const { assertCurrentDatabase, getDisposableIntegrationDatabaseName } =
  require('./helpers/integration-database');

async function readFrame(reader, state) {
  while (!state.buffer.includes('\n\n')) {
    const { value, done } = await reader.read();
    assert.equal(done, false);
    state.buffer += state.decoder.decode(value, { stream: true });
  }
  const end = state.buffer.indexOf('\n\n');
  const frame = state.buffer.slice(0, end);
  state.buffer = state.buffer.slice(end + 2);
  return frame;
}

test('a real review updates a second authenticated rating viewer with no review text in SSE', {
  timeout: 15000,
}, async () => {
  const database = getDisposableIntegrationDatabaseName();
  const client = await pool.connect();
  const controller = new AbortController();
  const events = createChangeEvents();
  let server;
  let reader;
  try {
    await assertCurrentDatabase(client, database);
    await client.query('BEGIN');
    const token = randomUUID().replaceAll('-', '');
    const { rows: [writer] } = await client.query(
      'INSERT INTO public.users (username, email, firebase_uid) VALUES ($1, $2, $3) RETURNING id',
      [`rating_${token.slice(0, 10)}`, `rating-${token}@example.invalid`, `rating-writer-${token}`]
    );
    const { rows: [location] } = await client.query(
      "INSERT INTO public.pharmacies (name, address) VALUES ('Synthetic r4 pharmacy', 'Synthetic address') RETURNING id"
    );
    const app = express();
    app.use(express.json());
    app.use('/api/pharmacies', createPharmacyRouter({
      authMiddleware(req, res, next) {
        const auth = req.get('Authorization');
        if (!['Bearer simulated-viewer', 'Bearer simulated-writer'].includes(auth)) return res.sendStatus(401);
        req.auth = { uid: auth };
        return next();
      },
      findUser: async uid => uid === 'Bearer simulated-writer' ? writer : null,
      repository: {
        findActivePharmacyById: id => pharmacy.findActivePharmacyById(id, client),
        createReview: (id, user, input) => pharmacy.createReview(id, user, input, client),
      },
      events,
    }));
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}/api/pharmacies`;
    const target = `${origin}/${location.id}`;
    const anonymous = await fetch(`${target}/rating-events`);
    assert.equal(anonymous.status, 401);
    await anonymous.text();
    const viewer = { Authorization: 'Bearer simulated-viewer' };
    const absent = await fetch(`${origin}/${randomUUID()}/rating-events`, { headers: viewer });
    assert.equal(absent.status, 404);
    await absent.text();
    const stream = await fetch(`${target}/rating-events`, { headers: viewer, signal: controller.signal });
    assert.equal(stream.status, 200);
    assert.match(stream.headers.get('content-type'), /^text\/event-stream/);
    reader = stream.body.getReader();
    const state = { buffer: '', decoder: new TextDecoder() };
    assert.match(await readFrame(reader, state), /^event: ready/m);

    const submit = () => fetch(`${target}/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer simulated-writer' },
      body: JSON.stringify({ rating: 4, review_text: 'Synthetic private fixture' }),
    });
    const saved = await submit();
    assert.equal(saved.status, 201);
    await saved.text();
    const event = await readFrame(reader, state);
    assert.equal(event, 'event: rating-changed\ndata: {"type":"rating"}');
    const aggregate = (await (await fetch(target)).json()).data;
    assert.equal(aggregate.review_count, 1);
    assert.equal(Number(aggregate.average_rating), 4);
    const duplicate = await submit();
    assert.equal(duplicate.status, 409);
    await duplicate.text();
  } finally {
    controller.abort();
    if (reader) await reader.cancel().catch(() => {});
    if (server) {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
    await client.query('ROLLBACK');
    client.release();
    await pool.end();
  }
});
