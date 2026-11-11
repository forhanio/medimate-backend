'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { pool } = require('../src/config/database');
const { withTransaction } = require('../src/database/transaction');

test('PostgreSQL transaction helper', async (t) => {
  t.after(async () => {
    await pool.end();
  });

  await t.test(
    'commits a successful transaction',
    async () => {
      const result = await withTransaction(async (client) => {
        const response = await client.query(
          'SELECT $1::text AS message, current_user AS db_user',
          ['Transaction completed']
        );

        return response.rows[0];
      });

      assert.equal(
        result.message,
        'Transaction completed'
      );

      assert.equal(result.db_user, 'medimate_app');
    }
  );

  await t.test(
    'rolls back and preserves the original error',
    async () => {
      const expectedError = new Error(
        'INTENTIONAL_TRANSACTION_FAILURE'
      );

      await assert.rejects(
        withTransaction(async (client) => {
          await client.query('SELECT 1');

          throw expectedError;
        }),
        (error) => error === expectedError
      );

      // Verify the pool remains usable after rollback.
      const response = await pool.query(
        'SELECT 1 AS result'
      );

      assert.equal(response.rows[0].result, 1);
    }
  );

  await t.test(
    'rejects an invalid transaction callback',
    async () => {
      await assert.rejects(
        withTransaction(null),
        {
          name: 'TypeError',
          message: 'Transaction callback must be a function',
        }
      );
    }
  );
});
