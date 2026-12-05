'use strict';

function parseAllowedOrigins(value) {
  if (value === undefined || value.trim() === '') {
    return [];
  }

  const origins = value.split(',').map((origin) => origin.trim());

  for (const origin of origins) {
    let parsed;

    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(
        'CORS_ALLOWED_ORIGINS must contain comma-separated HTTP(S) origins'
      );
    }

    if (
      !origin ||
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      parsed.origin !== origin
    ) {
      throw new Error(
        'CORS_ALLOWED_ORIGINS must contain comma-separated HTTP(S) origins'
      );
    }
  }

  return [...new Set(origins)];
}

function createCorsOriginPolicy({
  nodeEnv = process.env.NODE_ENV,
  allowedOrigins = process.env.CORS_ALLOWED_ORIGINS,
} = {}) {
  const origins = parseAllowedOrigins(allowedOrigins);
  const allowAnyOrigin =
    nodeEnv === 'development' && origins.length === 0;

  return (origin, callback) => {
    if (!origin) {
      return callback(null, false);
    }

    return callback(
      null,
      allowAnyOrigin || origins.includes(origin)
    );
  };
}

module.exports = {
  createCorsOriginPolicy,
  parseAllowedOrigins,
};
