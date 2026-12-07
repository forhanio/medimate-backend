'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const { pool } = require('../src/config/database');
const {
  consumeHealthAssistantRequest,
  pruneHealthAssistantRateLimits,
} = require('../src/repositories/health-assistant-rate-limit.repository');
const {
  getDisposableIntegrationDatabaseName,
  assertCurrentDatabase,
} = require('./helpers/integration-database');

test('shares a quota across concurrent database sessions and renews an expired window', async (t) => {
  const expected = getDisposableIntegrationDatabaseName();
  let second;
  const first = await pool.connect();
  t.after(async () => {
    first.release();
    second?.release();
    await pool.end();
  });
  second = await pool.connect();
  await assertCurrentDatabase(first, expected);
  await assertCurrentDatabase(second, expected);

  const user = randomUUID();
  const userKey = createHash('sha256').update(user).digest();
  const attempts = await Promise.all([first, second].map(async (client) => {
    let allowed = 0;
    for (let index = 0; index < 6; index++) {
      if (await consumeHealthAssistantRequest(user, 3, 60000, client)) allowed++;
    }
    return allowed;
  }));
  assert.equal(attempts[0] + attempts[1], 3);
  assert.equal(await consumeHealthAssistantRequest(randomUUID(), 3, 60000, second), true);

  await first.query(`UPDATE medimate_private.health_assistant_rate_limits
    SET expires_at = NOW() - INTERVAL '1 minute' WHERE user_key = $1`, [userKey]);
  assert.equal(await consumeHealthAssistantRequest(user, 3, 60000, second), true);
  const { rows: [quota] } = await first.query(`SELECT requests
    FROM medimate_private.health_assistant_rate_limits WHERE user_key = $1`, [userKey]);
  assert.equal(quota.requests, 1);

  await first.query(`UPDATE medimate_private.health_assistant_rate_limits
    SET expires_at = NOW() - INTERVAL '2 days' WHERE user_key = $1`, [userKey]);
  await pruneHealthAssistantRateLimits(second);
  const { rowCount } = await first.query(`SELECT 1
    FROM medimate_private.health_assistant_rate_limits WHERE user_key = $1`, [userKey]);
  assert.equal(rowCount, 0);
});
