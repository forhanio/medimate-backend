'use strict';

const { createHash } = require('node:crypto');
const { query } = require('../database/query');

async function consumeHealthAssistantRequest(userId, maxRequests, windowMs, db = { query }) {
  const userKey = createHash('sha256').update(userId).digest();
  const result = await db.query(`
    INSERT INTO medimate_private.health_assistant_rate_limits AS quota
      (user_key, expires_at, requests)
    VALUES ($1, statement_timestamp() + $2::integer * INTERVAL '1 millisecond', 1)
    ON CONFLICT (user_key) DO UPDATE
      SET expires_at = CASE WHEN quota.expires_at <= statement_timestamp()
                            THEN EXCLUDED.expires_at ELSE quota.expires_at END,
          requests = CASE WHEN quota.expires_at <= statement_timestamp()
                          THEN 1 ELSE quota.requests + 1 END
      WHERE quota.expires_at <= statement_timestamp() OR quota.requests < $3
    RETURNING requests
  `, [userKey, windowMs, maxRequests]);

  return result.rowCount === 1;
}

async function pruneHealthAssistantRateLimits(db = { query }) {
  await db.query(`
    DELETE FROM medimate_private.health_assistant_rate_limits
    WHERE user_key IN (
      SELECT user_key FROM medimate_private.health_assistant_rate_limits
      WHERE expires_at < statement_timestamp() - INTERVAL '1 day'
      ORDER BY expires_at
      LIMIT 1000 FOR UPDATE SKIP LOCKED
    )
  `);
}

module.exports = { consumeHealthAssistantRequest, pruneHealthAssistantRateLimits };
