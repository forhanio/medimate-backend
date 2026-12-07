'use strict';

const { once } = require('node:events');
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createReportRouter } = require('../src/routes/report.routes');
const { monthRange, crystalAdherenceXml } = require('../src/services/crystal-adherence-export');

test('Crystal report covers every date in the calendar month using recorded outcomes only', () => {
  assert.deepEqual(monthRange('2024-02'), { from: '2024-02-01', to: '2024-02-29' });
  assert.equal(monthRange('2026-02').to, '2026-02-28');
  assert.equal(monthRange('2026-12').to, '2026-12-31');
  assert.throws(() => monthRange('2026-13'));
  const xml = crystalAdherenceXml('2024-02', [{ day: '2024-02-29', taken: 4, missed: 2, skipped: 1 }]);
  assert.equal((xml.match(/<DailyAdherence>/g) ?? []).length, 29);
  assert.match(xml, /<OutcomeDate>2024-02-01<\/OutcomeDate>\s+<Taken>0<\/Taken>\s+<Missed>0<\/Missed>/);
  assert.match(xml, /<OutcomeDate>2024-02-29<\/OutcomeDate>\s+<Taken>4<\/Taken>\s+<Missed>2<\/Missed>/);
  assert.throws(() => crystalAdherenceXml('2024-02', [{ day: '2024-02-29', taken: -1 }]));
});

test('Crystal download verifies owner, rejects extra inputs and omits patient identifiers', async () => {
  const patient = '11111111-1111-4111-8111-111111111111';
  const owner = '22222222-2222-4222-8222-222222222222';
  const calls = [];
  const app = express();
  app.use('/api/reports', createReportRouter({
    authMiddleware(req, res, next) {
      if (!req.get('Authorization')) return res.sendStatus(401);
      req.auth = { uid: req.get('Authorization') };
      return next();
    },
    findUser: async uid => ({ id: uid === 'Bearer owner' ? owner : 'other' }),
    repository: {
      async findOwnedPatient(id, userId) {
        return id === patient && userId === owner ? { display_name: 'PRIVATE FIXTURE' } : null;
      },
      async recordedOutcomes(...args) {
        calls.push(args);
        return [{ day: '2026-11-12', status: 'MISSED', count: 2 }];
      },
    },
  }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}/api/reports/crystal-adherence?patient_id=${patient}&month=2026-11`;
  const get = (who, extra = '') => fetch(url + extra, {
    headers: who ? { Authorization: `Bearer ${who}` } : {},
  });
  try {
    for (const [who, extra, status] of [['', '', 401], ['other', '', 404], ['owner', '&user_id=other', 400]]) {
      const response = await get(who, extra);
      assert.equal(response.status, status);
      await response.arrayBuffer();
    }
    const result = await get('owner');
    const body = await result.text();
    assert.equal(result.status, 200);
    assert.match(result.headers.get('content-type'), /^application\/xml/);
    assert.match(result.headers.get('content-disposition'), /medimate-adherence-2026-11\.xml/);
    assert.equal(result.headers.get('cache-control'), 'no-store');
    assert.match(body, /<Missed>2<\/Missed>/);
    assert.doesNotMatch(body, /PRIVATE FIXTURE|11111111|22222222/);
    assert.deepEqual(calls, [[patient, owner, '2026-11-01', '2026-11-30']]);
  } finally {
    await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  }
});
