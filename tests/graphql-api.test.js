'use strict';
const { once } = require('node:events');
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createGraphqlRouter } = require('../src/routes/graphql.routes');

test('authenticated GraphQL binds patients to the verified caller and rejects other fields', async () => {
  const seen = [];
  const app = express();
  app.use(express.json());
  app.use('/api/graphql', createGraphqlRouter({
    authorize(req, res, next) {
      if (!req.get('Authorization')) return res.sendStatus(401);
      req.auth = { uid: 'verified-qa', emailVerified: true };
      next();
    },
    async findUser(uid) {
      seen.push(uid);
      return { id: 'qa-application-user' };
    },
    async listPatients(userId) {
      seen.push(userId);
      return [{ id: 'fixture', display_name: 'Synthetic', relationship: 'SELF', allergies: 'not in public selection' }];
    },
  }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const endpoint = `http://127.0.0.1:${server.address().port}/api/graphql`;
  function ask(query, token) {
    return fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer qa' } : {}) },
      body: JSON.stringify({ query }),
    });
  }
  try {
    const missing = await ask('{ viewer { uid } }', false);
    assert.equal(missing.status, 401);
    await missing.body.cancel();
    const valid = await ask('{ viewer { uid } patients { displayName } again: patients { id } }', true);
    assert.equal(valid.status, 200);
    assert.equal(valid.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await valid.json(), { data: {
      viewer: { uid: 'verified-qa' },
      patients: [{ displayName: 'Synthetic' }],
      again: [{ id: 'fixture' }],
    } });
    assert.deepEqual(seen, ['verified-qa', 'qa-application-user']);
    for (const query of ['{ patients { allergies } }', '{ patients(userId:"someone") { id } }']) {
      const invalid = await ask(query, true);
      assert.equal(invalid.status, 400);
      assert.equal((await invalid.json()).errors.length, 1);
    }
    assert.equal(seen.length, 2);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
