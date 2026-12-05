'use strict';

const LOOPBACK_HOSTS = new Set([
  '127.0.0.1',
  '::1',
]);

function isLocalPrescriptionUploadEnabled({
  nodeEnv = process.env.NODE_ENV,
  enabled = process.env.ENABLE_LOCAL_PRESCRIPTION_UPLOAD,
  host = process.env.HOST || '127.0.0.1',
} = {}) {
  return (
    nodeEnv === 'development' &&
    enabled === 'true' &&
    LOOPBACK_HOSTS.has(host)
  );
}

function isPrescriptionUploadEnabled({
  nodeEnv = process.env.NODE_ENV,
  enabled = process.env.ENABLE_PRESCRIPTION_UPLOAD,
  localEnabled = process.env.ENABLE_LOCAL_PRESCRIPTION_UPLOAD,
  host = process.env.HOST || '127.0.0.1',
} = {}) {
  if (nodeEnv === 'staging' || nodeEnv === 'production') {
    return enabled === 'true';
  }

  return isLocalPrescriptionUploadEnabled({
    nodeEnv,
    enabled: localEnabled,
    host,
  });
}

module.exports = {
  isLocalPrescriptionUploadEnabled,
  isPrescriptionUploadEnabled,
};
