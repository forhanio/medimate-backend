'use strict';

class DatabaseOperationError extends Error {
  constructor(message, statusCode, code) {
    super(message);

    this.name = 'DatabaseOperationError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function mapDatabaseError(error) {
  switch (error?.code) {
    case '23505':
      return new DatabaseOperationError(
        'A record with these details already exists',
        409,
        'DUPLICATE_RECORD'
      );

    case '23503':
      return new DatabaseOperationError(
        'Related record does not exist or is in use',
        409,
        'FOREIGN_KEY_CONFLICT'
      );

    case '23514':
      return new DatabaseOperationError(
        'Record violates a data constraint',
        400,
        'CHECK_CONSTRAINT_FAILED'
      );

    case '23502':
      return new DatabaseOperationError(
        'Required data is missing',
        400,
        'NOT_NULL_VIOLATION'
      );

    default:
      return new DatabaseOperationError(
        'Database operation failed',
        500,
        'DATABASE_ERROR'
      );
  }
}

module.exports = {
  DatabaseOperationError,
  mapDatabaseError,
};
