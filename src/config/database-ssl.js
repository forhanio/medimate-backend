'use strict';

const fs = require('node:fs');
const path = require('node:path');

function getDatabaseSslOptions({
  nodeEnv = process.env.NODE_ENV,
  mode = process.env.DB_SSL_MODE,
  caPath = process.env.DB_SSL_CA,
} = {}) {
  if (mode !== undefined && mode !== null && typeof mode !== 'string') {
    throw new Error('DB_SSL_MODE must be disable or verify-full');
  }

  if (caPath !== undefined && caPath !== null && typeof caPath !== 'string') {
    throw new Error('DB_SSL_CA must be an absolute file path');
  }

  const configuredMode =
    mode?.trim().toLowerCase() ||
    (nodeEnv === 'production' ? 'verify-full' : 'disable');

  if (!['disable', 'verify-full'].includes(configuredMode)) {
    throw new Error('DB_SSL_MODE must be disable or verify-full');
  }

  if (nodeEnv === 'production' && configuredMode !== 'verify-full') {
    throw new Error('Production PostgreSQL connections require verified TLS');
  }

  const configuredCaPath = caPath?.trim();

  if (configuredMode === 'disable') {
    if (configuredCaPath) {
      throw new Error('DB_SSL_CA requires DB_SSL_MODE=verify-full');
    }

    return false;
  }

  if (configuredCaPath && !path.isAbsolute(configuredCaPath)) {
    throw new Error('DB_SSL_CA must be an absolute file path');
  }

  return {
    rejectUnauthorized: true,
    ...(configuredCaPath
      ? { ca: fs.readFileSync(configuredCaPath) }
      : {}),
  };
}

module.exports = {
  getDatabaseSslOptions,
};
