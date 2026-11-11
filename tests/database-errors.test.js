'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  DatabaseOperationError,
  mapDatabaseError,
} = require('../src/utils/database-errors');

test('PostgreSQL error mapping', async (t) => {
  const cases = [
    ['23505', 409, 'DUPLICATE_RECORD'],
    ['23503', 409, 'FOREIGN_KEY_CONFLICT'],
    ['23514', 400, 'CHECK_CONSTRAINT_FAILED'],
    ['23502', 400, 'NOT_NULL_VIOLATION'],
  ];

  for (const [pgCode, statusCode, appCode] of cases) {
    await t.test(`maps PostgreSQL ${pgCode}`, () => {
      const result = mapDatabaseError({
        code: pgCode,
        detail: 'Sensitive database information',
      });

      assert.ok(result instanceof DatabaseOperationError);
      assert.equal(result.statusCode, statusCode);
      assert.equal(result.code, appCode);

      assert.equal(
        result.message.includes('Sensitive database'),
        false
      );
    });
  }

  await t.test('maps unknown errors safely', () => {
    const result = mapDatabaseError({
      code: 'UNKNOWN',
      detail: 'Internal connection details',
    });

    assert.equal(result.statusCode, 500);
    assert.equal(result.code, 'DATABASE_ERROR');
    assert.equal(result.message, 'Database operation failed');
  });

  await t.test('handles missing error object', () => {
    const result = mapDatabaseError(undefined);

    assert.equal(result.statusCode, 500);
    assert.equal(result.code, 'DATABASE_ERROR');
  });
});
