'use strict';

const { createHash, randomUUID } = require('node:crypto');
const { readBoundedResponse } = require('../src/services/read-bounded-response');
const { stagingConfig } = require('./check-staging-api');

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const aiPath = '/api/ai/health-assistant';

function makeSyntheticPdf() {
  const stream = 'BT /F1 18 Tf 64 720 Td (MediMate QA - synthetic document) Tj ET\n';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const startXref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${startXref}\n%%EOF\n`;
  return Buffer.from(pdf, 'ascii');
}

async function checkSyntheticAcceptance(config, {
  checkAiProvider = false,
  checkAiQuota = false,
  fetchImpl = globalThis.fetch,
  report = console.log,
} = {}) {
  const { owner, other } = config.tokens;
  if (!owner || !other) throw new Error('Two authorized synthetic test tokens are required');

  async function request(label, path, { expected, token, method = 'GET', json, form, consent, validate } = {}) {
    let response;
    try {
      const headers = new Headers();
      if (token) headers.set('Authorization', `Bearer ${token}`);
      if (json) headers.set('Content-Type', 'application/json');
      if (consent) headers.set('X-MediMate-AI-Consent', '1');
      response = await fetchImpl(new URL(path, config.baseUrl), {
        method, headers, body: form ?? (json && JSON.stringify(json)), redirect: 'error',
        signal: AbortSignal.timeout(25000),
      });
    } catch {
      throw new Error(`${label}: network request failed`);
    }
    try {
      const passed = [].concat(expected).includes(response.status);
      if (!passed) throw new Error(`${label}: expected HTTP ${expected}, received ${response.status}`);
      let result;
      if (validate) {
        try {
          result = await validate(response);
        } catch {
          throw new Error(`${label}: response validation failed`);
        }
      }
      report(`PASS ${label} (HTTP ${response.status})`);
      return result;
    } finally {
      await response.body?.cancel().catch(() => {});
    }
  }

  async function jsonData(response) {
    const body = JSON.parse((await readBoundedResponse(response, 128 * 1024)).toString('utf8'));
    if (body.success !== true) throw new Error('Expected success');
    return body.data;
  }

  async function verifyAccount(response) {
    const data = await jsonData(response);
    if (typeof data?.uid !== 'string' || data.emailVerified !== true) throw new Error('Account not verified');
    return data.uid;
  }

  async function readId(response) {
    const record = await jsonData(response);
    if (!uuid.test(record?.id ?? '')) throw new Error('Missing record ID');
    return record.id;
  }

  await request('Expected release revision', '/api/health', {
    expected: 200,
    validate: async (response) => {
      const body = JSON.parse((await readBoundedResponse(response, 4096)).toString('utf8'));
      if (body.success !== true || !config.revision || !body.revision?.startsWith(config.revision)) {
        throw new Error('Unexpected API revision');
      }
    },
  });
  const ownerId = await request('Verified owner session', '/api/auth/me', { expected: 200, token: owner, validate: verifyAccount });
  const otherId = await request('Verified other session', '/api/auth/me', { expected: 200, token: other, validate: verifyAccount });
  if (ownerId === otherId) throw new Error('Use two distinct synthetic accounts');

  let patientId;
  let prescriptionId;
  let failure;
  try {
    patientId = await request('Create synthetic family profile', '/api/patients', {
      expected: 201, token: owner, method: 'POST', validate: readId,
      json: { display_name: `MediMate QA ${randomUUID().slice(0, 8)}`, relationship: 'OTHER', timezone: 'Asia/Dhaka' },
    });
    await request('Family profile denied to second account', `/api/patients/${patientId}`, { expected: 404, token: other });
    const pdf = makeSyntheticPdf();
    const expectedHash = createHash('sha256').update(pdf).digest('hex');
    const form = new FormData();
    form.set('patient_id', patientId);
    form.set('file', new Blob([pdf], { type: 'application/pdf' }), 'medimate-qa-synthetic.pdf');
    prescriptionId = await request('Upload synthetic prescription', '/api/prescriptions', {
      expected: 201, token: owner, method: 'POST', form, validate: readId,
    });
    const path = `/api/prescriptions/${prescriptionId}`;
    await request('View prescription metadata', path, {
      expected: 200, token: owner,
      validate: async (response) => {
        const item = await jsonData(response);
        if (item.id !== prescriptionId || item.mime_type !== 'application/pdf' || Object.hasOwn(item, 'file_key')) {
          throw new Error('Invalid prescription metadata');
        }
      },
    });
    await request('Owner download matches uploaded bytes', `${path}/file`, {
      expected: 200, token: owner,
      validate: async (response) => {
        const bytes = await readBoundedResponse(response, 10 * 1024 * 1024);
        if (!response.headers.get('content-type')?.startsWith('application/pdf') ||
            response.headers.get('cache-control') !== 'no-store' ||
            createHash('sha256').update(bytes).digest('hex') !== expectedHash) {
          throw new Error('Unexpected document download');
        }
      },
    });
    await request('Unsigned file download denied', `${path}/file`, { expected: 401 });
    await request('Cross-account file download denied', `${path}/file`, { expected: 404, token: other });
    await request('Cross-account deletion denied', path, { expected: 404, method: 'DELETE', token: other });
    await request('Owner deletes synthetic prescription', path, { expected: 204, method: 'DELETE', token: owner });
    prescriptionId = undefined;
    await request('Deleted file becomes inaccessible', `${path}/file`, { expected: 404, token: owner });
  } catch (error) {
    failure = error;
  } finally {
    try {
      if (prescriptionId) await request('Cleanup synthetic prescription', `/api/prescriptions/${prescriptionId}`, {
        expected: [204, 404], method: 'DELETE', token: owner,
      });
      if (patientId) await request('Cleanup synthetic family profile', `/api/patients/${patientId}`, {
        expected: [200, 404], method: 'DELETE', token: owner,
      });
    } catch (error) {
      report(`FAIL ${error.message}`);
      failure ??= error;
    }
  }
  if (failure) throw failure;

  if (checkAiProvider || checkAiQuota) {
    await request('AI request denied without consent', aiPath, {
      token: owner, expected: 403, method: 'POST', json: { message: '' },
    });
  }
  if (checkAiProvider) {
    await request('Live provider returns an educational response', aiPath, {
      token: owner, expected: 200, method: 'POST', consent: true,
      json: { message: 'In general, what does the expiry date on a medicine package mean?' },
      validate: async (response) => {
        const data = await jsonData(response);
        if (!data.answer?.trim() || !data.disclaimer?.trim() || !data.model?.trim()) {
          throw new Error('Invalid AI response contract');
        }
      },
    });
  }
  if (checkAiQuota) {
    for (let index = 1; index <= 8; index++) {
      await request(`AI quota admits validation request ${index}`, aiPath, {
        token: other, expected: 422, method: 'POST', consent: true, json: { message: '' },
      });
    }
    await request('AI quota rejects the ninth request', aiPath, {
      token: other, expected: 429, method: 'POST', consent: true, json: { message: '' },
      validate: async (response) => {
        if (!(Number(response.headers.get('Retry-After')) > 0)) throw new Error('Retry-After missing');
      },
    });
  }
  if (!checkAiProvider) report('SKIP live AI provider (requires explicit --ai-provider)');
  if (!checkAiQuota) report('SKIP live AI quota (requires explicit --ai-quota and a fresh quota window)');
}

if (require.main === module) {
  const options = process.argv.slice(2);
  if (!options.includes('--synthetic-writes') ||
      options.some((option) => !['--synthetic-writes', '--ai-provider', '--ai-quota'].includes(option))) {
    console.error('Use --synthetic-writes with two designated QA accounts. Optional: --ai-provider --ai-quota.');
    process.exitCode = 2;
  } else {
    Promise.resolve()
      .then(() => checkSyntheticAcceptance(stagingConfig(process.env), {
        checkAiProvider: options.includes('--ai-provider'), checkAiQuota: options.includes('--ai-quota'),
      }))
      .catch((error) => {
        console.error('FAIL', error instanceof TypeError ? 'Invalid acceptance configuration' : error.message);
        process.exitCode = 1;
      });
  }
}

module.exports = { checkSyntheticAcceptance, makeSyntheticPdf };
