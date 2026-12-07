'use strict';

require('dotenv').config({ quiet: true });

const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Client } = require('pg');

const BACKEND_ROOT = path.resolve(__dirname, '..');
const WORKSPACE_ROOT = path.resolve(BACKEND_ROOT, '..');
const EXPECTED_MIGRATIONS = [
  ['001', 'Create users and patient_profiles'],
  ['002', 'Create medicines and prescriptions'],
  ['003', 'Create dose schedules and dose logs'],
  ['004', 'Create pharmacy community and notification tables'],
  ['005', 'Add optional medicine refill thresholds'],
  ['006', 'Add community moderation and administrator audit'],
  ['007', 'Add administrator user moderation'],
  ['008', 'Retry prescription file deletions after removing metadata'],
  ['009', 'Share AI health assistant request limits across API instances'],
];

function isLoopbackHost(host) {
  const normalized = host.trim().toLowerCase();
  return normalized === 'localhost' ||
    normalized === '::1' ||
    normalized.startsWith('127.');
}

function isInside(parent, target) {
  const relative = path.relative(parent, target);
  return relative === '' ||
    (relative !== '..' &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative));
}

function validateLocalDemoEnvironment(
  env = process.env,
  {
    homeDirectory = os.homedir(),
    workspaceRoot = WORKSPACE_ROOT,
    backendRoot = BACKEND_ROOT,
  } = {},
) {
  const host = env.HOST || '127.0.0.1';
  const port = Number(env.PORT || '5000');
  const databasePort = Number(env.DB_PORT || '5432');
  const storageDirectory = env.PRESCRIPTION_STORAGE_DIR;

  if (env.NODE_ENV !== 'development') {
    throw new Error('NODE_ENV must be development.');
  }
  if (!isLoopbackHost(host)) {
    throw new Error('The local API must bind to a loopback address.');
  }
  if (!isLoopbackHost(env.DB_HOST || '')) {
    throw new Error('The local demo requires a loopback PostgreSQL host.');
  }
  if (env.DB_NAME !== 'medimate_dev' || env.DB_USER !== 'medimate_app') {
    throw new Error('The local demo is restricted to medimate_dev/medimate_app.');
  }
  if (!env.DB_PASSWORD) {
    throw new Error('DB_PASSWORD is required in the protected local environment.');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535 ||
      !Number.isInteger(databasePort) || databasePort < 1 ||
      databasePort > 65535) {
    throw new Error('Invalid local API or PostgreSQL port.');
  }
  if (env.FIREBASE_PROJECT_ID !== 'medimate-dev-forhan') {
    throw new Error('The local demo requires the development Firebase project.');
  }
  if (env.ENABLE_PRESCRIPTION_UPLOAD === 'true' ||
      env.ENABLE_LOCAL_PRESCRIPTION_UPLOAD === 'true') {
    throw new Error('Prescription uploads must remain disabled for local demo.');
  }
  if ((env.PRESCRIPTION_STORAGE_DRIVER || 'local') !== 'local') {
    throw new Error('The local demo requires local prescription storage.');
  }
  if (!path.isAbsolute(storageDirectory || '')) {
    throw new Error('PRESCRIPTION_STORAGE_DIR must be an absolute external path.');
  }
  if (isInside(path.resolve(workspaceRoot), path.resolve(storageDirectory))) {
    throw new Error('Prescription storage must be outside the workspace.');
  }

  const envFile = path.join(backendRoot, '.env');
  try {
    const info = fs.lstatSync(envFile);
    if (
      !info.isFile() ||
      info.isSymbolicLink() ||
      (info.mode & 0o077) !== 0 ||
      (typeof process.getuid === 'function' && info.uid !== process.getuid())
    ) {
      throw new Error('The local .env file must be a private user-owned regular file.');
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const credentialPath = env.GOOGLE_APPLICATION_CREDENTIALS ||
    path.join(
      homeDirectory,
      '.config',
      'gcloud',
      'application_default_credentials.json',
    );
  let credential;
  try {
    const info = fs.lstatSync(credentialPath);
    if (
      !info.isFile() ||
      info.isSymbolicLink() ||
      (info.mode & 0o077) !== 0 ||
      (typeof process.getuid === 'function' && info.uid !== process.getuid())
    ) {
      throw new Error('ADC must be a private user-owned regular file.');
    }
    credential = JSON.parse(fs.readFileSync(credentialPath, 'utf8'));
  } catch {
    throw new Error('Firebase Application Default Credentials are unavailable or invalid.');
  }
  if (
    !credential ||
    typeof credential !== 'object' ||
    (credential.project_id &&
      credential.project_id !== env.FIREBASE_PROJECT_ID)
  ) {
    throw new Error('Firebase credentials do not match the development project.');
  }

  return { host, port, databasePort };
}

async function verifyLocalDatabase(env, configuration) {
  const client = new Client({
    host: env.DB_HOST,
    port: configuration.databasePort,
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    connectionTimeoutMillis: 5000,
    ssl: false,
    application_name: 'medimate_local_demo_preflight',
  });

  try {
    await client.connect();
    await client.query('BEGIN READ ONLY');
    const result = await client.query(`
      SELECT current_database() AS database_name,
             current_user AS role_name,
             inet_server_addr()::text AS server_address,
             inet_server_port() AS server_port,
             current_setting('server_version_num')::integer AS version_num,
             (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS is_superuser,
             (SELECT json_agg(json_build_array(version::text, description)
                              ORDER BY version::text)
                FROM public.schema_migrations) AS migrations
    `);
    await client.query('ROLLBACK');

    const row = result.rows[0];
    if (
      row.database_name !== 'medimate_dev' ||
      row.role_name !== 'medimate_app' ||
      !isLoopbackHost(row.server_address || '') ||
      row.server_port !== configuration.databasePort ||
      row.version_num < 180000 ||
      row.version_num >= 190000 ||
      row.is_superuser !== false ||
      JSON.stringify(row.migrations) !== JSON.stringify(EXPECTED_MIGRATIONS)
    ) {
      throw new Error('Database identity, privileges, version, or migration history mismatch.');
    }
  } catch {
    try {
      await client.query('ROLLBACK');
    } catch {
      // The connection may not have reached an open transaction.
    }
    throw new Error('Local PostgreSQL preflight failed; no server was started.');
  } finally {
    await client.end().catch(() => {});
  }
}

async function ensurePortAvailable(host, port) {
  await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', () => reject(new Error('Local API port is unavailable.')));
    server.listen(port, host, () => server.close((error) => {
      if (error) reject(new Error('Unable to release local API preflight socket.'));
      else resolve();
    }));
  });
}

async function main() {
  const configuration = validateLocalDemoEnvironment();
  await ensurePortAvailable(configuration.host, configuration.port);
  await verifyLocalDatabase(process.env, configuration);
  console.log('Local development database and Firebase configuration verified.');
  console.log('Starting the API on loopback. Press Ctrl-C to stop.');

  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: BACKEND_ROOT,
    env: process.env,
    stdio: 'inherit',
  });

  const forwardSignal = (signal) => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill(signal);
    }
  };
  process.once('SIGINT', forwardSignal);
  process.once('SIGTERM', forwardSignal);

  child.once('error', () => {
    console.error('Unable to start the local MediMate API process.');
    process.exitCode = 1;
  });
  child.once('exit', (code, signal) => {
    process.removeListener('SIGINT', forwardSignal);
    process.removeListener('SIGTERM', forwardSignal);
    process.exitCode = code ?? (signal ? 1 : 0);
  });
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  isLoopbackHost,
  validateLocalDemoEnvironment,
};
