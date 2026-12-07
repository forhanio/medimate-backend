'use strict';

const { createHash } = require('node:crypto');
const { readBoundedResponse } = require('../src/services/read-bounded-response');
const { MAX_FILE_BYTES } = require('../src/storage/local-prescription-storage');

function stagingConfig(env) {
  const baseUrl = new URL(env.MEDIMATE_STAGING_URL ?? '');
  if (baseUrl.protocol !== 'https:' || baseUrl.username || baseUrl.password ||
      baseUrl.pathname !== '/' || baseUrl.search || baseUrl.hash) {
    throw new Error('Invalid staging origin');
  }

  const tokens = {
    development: env.MEDIMATE_QA_DEV_TOKEN,
    owner: env.MEDIMATE_QA_OWNER_TOKEN,
    other: env.MEDIMATE_QA_OTHER_TOKEN,
    admin: env.MEDIMATE_QA_ADMIN_TOKEN,
  };
  const suppliedTokens = Object.values(tokens).filter(Boolean);
  if (suppliedTokens.some((token) => !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) ||
      new Set(suppliedTokens).size !== suppliedTokens.length) {
    throw new Error('Invalid staging test tokens');
  }

  const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
  const pharmacyId = env.MEDIMATE_QA_PHARMACY_ID;
  const prescriptionId = env.MEDIMATE_QA_PRESCRIPTION_ID;
  const prescriptionSha256 = env.MEDIMATE_QA_PRESCRIPTION_SHA256;
  const revision = env.MEDIMATE_STAGING_EXPECTED_REVISION;
  if ((pharmacyId && !uuid.test(pharmacyId)) ||
      (revision && !/^[a-f0-9]{7,64}$/.test(revision)) ||
      ((prescriptionId || prescriptionSha256) &&
        (!uuid.test(prescriptionId ?? '') || !/^[a-f0-9]{64}$/.test(prescriptionSha256 ?? '')))) {
    throw new Error('Invalid staging test fixture');
  }

  return { baseUrl, tokens, revision, pharmacyId, prescriptionId, prescriptionSha256 };
}

async function checkStagingApi(config, { fetchImpl = globalThis.fetch, report = console.log } = {}) {
  let failed = false;
  function skip(name, requirement) {
    report(`SKIP ${name} (${requirement})`);
  }

  async function check(name, path, status, { token, verify } = {}) {
    try {
      const response = await fetchImpl(new URL(path, config.baseUrl), {
        method: 'GET',
        redirect: 'error',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: AbortSignal.timeout(15000),
      });
      const passed = response.status === status && (!verify || await verify(response));
      await response.body?.cancel().catch(() => {});
      report(`${passed ? 'PASS' : 'FAIL'} ${name} (HTTP ${response.status})`);
      failed ||= !passed;
      return passed;
    } catch {
      report(`FAIL ${name} (request or validation error)`);
      failed = true;
      return false;
    }
  }

  const { tokens, revision, pharmacyId, prescriptionId, prescriptionSha256 } = config;
  const live = await check('API health', '/api/health', 200, {
    verify: async (response) => {
      const body = JSON.parse((await readBoundedResponse(response, 4096)).toString('utf8'));
      return body?.success === true && (!revision ||
        (typeof body.revision === 'string' && body.revision.startsWith(revision)));
    },
  });
  if (!live) return false;
  await check('Database health', '/api/health/database', 200);
  await check('Community requires sign-in', '/api/community/posts?limit=1', 401);
  await check('Admin requires sign-in', '/api/admin/overview', 401);
  await check('Prescriptions require sign-in', '/api/prescriptions', 401);
  await check('Pharmacy list', '/api/pharmacies?limit=1', 200);
  if (pharmacyId) {
    await check('Pharmacy review list', `/api/pharmacies/${pharmacyId}/reviews?limit=1`, 200);
  } else {
    skip('Pharmacy review list', 'requires a staging pharmacy fixture');
  }

  if (tokens.development) {
    const rejected = await check('Development Firebase token rejected', '/api/auth/me', 401, {
      token: tokens.development,
    });
    if (!rejected) return false;
  } else {
    skip('Development Firebase token rejection', 'requires a synthetic development token');
  }

  if (tokens.owner) {
    await check('Staging owner Firebase sign-in', '/api/auth/me', 200, { token: tokens.owner });
    await check('Signed-in community feed', '/api/community/posts?limit=1', 200, { token: tokens.owner });
    await check('Ordinary user denied admin access', '/api/admin/overview', 403, { token: tokens.owner });
  } else {
    skip('Staging owner, community feed and ordinary admin denial', 'requires a synthetic owner token');
  }

  if (tokens.admin) {
    await check('Staging admin access', '/api/admin/overview', 200, { token: tokens.admin });
    await check('Staging admin audit access', '/api/admin/audit?limit=1', 200, { token: tokens.admin });
  } else {
    skip('Staging admin overview and audit', 'requires a synthetic admin token');
  }

  if (prescriptionId && tokens.owner && tokens.other) {
    const path = `/api/prescriptions/${prescriptionId}/file`;
    await check('Prescription fixture survives deployment and matches its checksum', path, 200, {
      token: tokens.owner,
      verify: async (response) => {
        if (response.headers.get('cache-control') !== 'no-store') return false;
        const bytes = await readBoundedResponse(response, MAX_FILE_BYTES);
        return createHash('sha256').update(bytes).digest('hex') === prescriptionSha256;
      },
    });
    const otherSignedIn = await check('Other staging Firebase sign-in', '/api/auth/me', 200, { token: tokens.other });
    if (otherSignedIn) await check('Prescription denied to another owner', path, 404, { token: tokens.other });
  } else {
    skip('Prescription checksum and ownership', 'requires two user tokens and a synthetic file fixture');
  }

  return !failed;
}

if (require.main === module) {
  Promise.resolve().then(() => checkStagingApi(stagingConfig(process.env))).then((passed) => {
    process.exitCode = passed ? 0 : 1;
  }).catch(() => {
    console.error('Invalid staging check configuration. Use the HTTPS staging origin and designated synthetic fixtures.');
    process.exitCode = 2;
  });
}

module.exports = { checkStagingApi, stagingConfig };
