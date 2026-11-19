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

module.exports = {
  isLocalPrescriptionUploadEnabled,
};
