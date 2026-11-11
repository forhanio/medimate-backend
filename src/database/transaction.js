'use strict';

const { pool } = require('../config/database');

/**
 * Execute a callback in a PostgreSQL transaction.
 *
 * Every query inside the callback must use the
 * dedicated client supplied to it.
 *
 * @param {Function} callback
 * @returns {Promise<*>}
 */
async function withTransaction(callback) {
  if (typeof callback !== 'function') {
    throw new TypeError(
      'Transaction callback must be a function'
    );
  }

  const client = await pool.connect();

  let transactionStarted = false;
  let discardClient = false;

  try {
    await client.query('BEGIN');
    transactionStarted = true;

    const result = await callback(client);

    await client.query('COMMIT');
    transactionStarted = false;

    return result;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch {
        discardClient = true;
      }
    } else {
      // BEGIN or connection setup may have failed.
      discardClient = true;
    }

    throw error;
  } finally {
    client.release(discardClient);
  }
}

module.exports = {
  withTransaction,
};
