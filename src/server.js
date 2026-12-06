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

      const code = allowedCodes.has(error?.code)
        ? error.code
        : 'OTHER';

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
