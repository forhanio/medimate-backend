const errorHandler = (err, req, res, next) => {
  const statusCode =
    Number.isInteger(err.status) &&
    err.status >= 400 &&
    err.status < 600
      ? err.status
      : 500;

  if (statusCode >= 500 && process.env.NODE_ENV !== 'test') {
    // Parser and database errors can carry request bodies and patient data.
    console.error('MediMate unhandled request error', 'status=' + statusCode);
  }

  const message = err.code === 'MEDIMATE_AUTH_UNAVAILABLE'
    ? 'Authentication service unavailable'
    : {
      400: 'Invalid request body',
      413: 'Request body is too large',
      415: 'Unsupported request content type',
    }[statusCode] ?? (statusCode >= 500 ? 'Internal server error' : 'Invalid request');

  res.status(statusCode).json({
    success: false,
    message,
  });
};

module.exports = errorHandler;
