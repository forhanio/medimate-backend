'use strict';

require('dotenv').config();

const app = require('./app');

const { pool } = require('./config/database');
const {
  checkPrescriptionStorageReady,
} = require('./config/prescription-storage');

const PORT = Number(process.env.PORT) || 5000;
const HOST = process.env.HOST || '127.0.0.1';

async function startServer() {
  // No listener is created until private storage is ready.
  await checkPrescriptionStorageReady();

  // Preserve dev/staging startup behavior; production fails closed when the
  // verified-TLS PostgreSQL connection cannot be established.
  if (process.env.NODE_ENV === 'production') {
    try {
      // Temporary safe cloud DNS diagnostic.
      const expectedHost =
        'aws-1-ap-southeast-2.pooler.supabase.com';
      const configuredHost = process.env.DB_HOST || '';

      console.log(
        'CLOUD_DB_HOST_EXACT=' +
        (configuredHost === expectedHost ? 'YES' : 'NO')
      );

      try {
        const dns = require('node:dns').promises;
        await dns.lookup(configuredHost, { family: 4 });
        console.log('CLOUD_DB_DNS=PASS');
      } catch (dnsError) {
        const allowed = ['ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH'];
        console.log(
          'CLOUD_DB_DNS=' +
          (allowed.includes(dnsError?.code)
            ? dnsError.code : 'FAILED_OTHER')
        );
      }

      await pool.query('SELECT 1');
    } catch (error) {
      const allowedCodes = new Set([
        '28P01', '28000', '3D000', '42501',
        'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT',
        'ECONNREFUSED', 'ENETUNREACH',
        'ERR_TLS_CERT_ALTNAME_INVALID',
        'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
        'SELF_SIGNED_CERT_IN_CHAIN',
        'CERT_HAS_EXPIRED'
      ]);

      const details = [
        error?.code,
        error?.message,
        error?.cause?.code,
        error?.cause?.message,
      ].filter((value) => typeof value === 'string')
        .join(' ')
        .toLowerCase();

      let code = allowedCodes.has(error?.code)
        ? error.code
        : 'OTHER';

      if (code === 'OTHER') {
        if (/altname|hostname mismatch|does not match/.test(details)) {
          code = 'TLS_HOSTNAME';
        } else if (/certificate|self.signed|unable.to.verify|issuer/.test(details)) {
          code = 'TLS_CERTIFICATE';
        } else if (/password authentication|invalid password|28p01/.test(details)) {
          code = 'AUTH_PASSWORD';
        } else if (/tenant or user not found|invalid user/.test(details)) {
          code = 'POOLER_USER';
        } else if (/getaddrinfo|enotfound|eai_again/.test(details)) {
          code = 'DNS';
        } else if (/timeout|timed out|etimedout/.test(details)) {
          code = 'TIMEOUT';
        } else if (/connect|econnreset|econnrefused|socket/.test(details)) {
          code = 'CONNECTION';
        }
      }

      const rawCode = String(error?.code ?? '');
      const safeCode = /^[A-Z][A-Z0-9_]{1,63}$/.test(rawCode)
        ? rawCode
        : 'UNKNOWN';

      const message = String(error?.message ?? '').toLowerCase();

      console.error('DB_FAILURE_DIAGNOSTIC', {
        code: safeCode,
        pooler_user_not_found:
          /tenant or user not found|tenant.*not found|invalid user/.test(message),
        dns_lookup_failed:
          /getaddrinfo|eai_again|enotfound/.test(message),
        tls_problem:
          /certificate|self.signed|altname|tls|ssl/.test(message),
        password_problem:
          /password authentication failed|invalid password/.test(message),
      });

      console.error(
        'MediMate startup blocked: verified production database connection is not ready',
        'error_code=' + code
      );
      await pool.end();
      process.exitCode = 1;
      return;
    }
  }

  const server = app.listen(PORT, HOST, () => {
    console.log(
      `MediMate API running at http://${HOST}:${PORT}`
    );
  });

  server.on('error', () => {
    console.error('MediMate API startup failed');
    process.exitCode = 1;
  });

  let shuttingDown = false;

  const shutdown = () => {
    if (shuttingDown) return;

    shuttingDown = true;

    server.close((error) => {
      if (error) {
        console.error('MediMate API shutdown failed');
        process.exitCode = 1;
        return;
      }

      console.log('MediMate API stopped');
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  return server;
}

startServer().catch(() => {
  // Avoid exposing internal storage paths and exception details.
  console.error(
    'MediMate startup blocked: private prescription storage is not ready'
  );

  process.exitCode = 1;
});
