'use strict';

const { pool } = require('../config/database');

/**
 * Execute a parameterized SQL query using the shared pool.
 *
 * @param {string} text - SQL query
 * @param {Array} params - Query parameters
 * @returns {Promise<import('pg').QueryResult>}
 */
async function query(text, params = []) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new TypeError('SQL query must be a non-empty string');
  }

  if (!Array.isArray(params)) {
    throw new TypeError('Query parameters must be an array');
  }

  return pool.query(text, params);
}

module.exports = {
  query,
};
