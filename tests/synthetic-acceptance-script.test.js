'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { checkSyntheticAcceptance, makeSyntheticPdf } = require('../scripts/check-synthetic-acceptance');

const patientId = '11111111-1111-4111-8111-111111111111';
const prescriptionId = '22222222-2222-4222-8222-222222222222';
const config = {
  baseUrl: new URL('https://staging.example.invalid'),
  revision: '2e695d6',
  tokens: { owner: 'synthetic.owner.token', other: 'synthetic.other.token' },
};

function makeFixture({ sameOwner = false, corruptFile = false } = {}) {
  const calls = [];
  let uploadedBytes;
  let quota = 0;
  async function fetchImpl(url, options) {
    assert.equal(url.origin, config.baseUrl.origin);
    assert.equal(options.redirect, 'error');
    const pathname = url.pathname;
    const method = options.method;
    const auth = options.headers.get('Authorization');
    const owner = auth === `Bearer ${config.tokens.owner}`;
    calls.push({ method, pathname });

    function success(data, status = 200) {
      return Response.json({ success: true, data }, { status });
    }

    if (pathname === '/api/health') return Response.json({ success: true, revision: '2e695d6aaa' });
    if (pathname === '/api/auth/me') return success({ uid: owner || sameOwner ? 'owner' : 'other', emailVerified: true });
    if (pathname === '/api/patients' && method === 'POST') {
      assert.ok(owner);
      assert.match(JSON.parse(options.body).display_name, /^MediMate QA /);
      return success({ id: patientId }, 201);
    }
    if (pathname === `/api/patients/${patientId}`) {
      return method === 'DELETE' && owner ? success({ id: patientId }) : new Response(null, { status: 404 });
    }
    if (pathname === '/api/prescriptions' && method === 'POST') {
      assert.ok(owner);
      assert.equal(options.body.get('patient_id'), patientId);
      const file = options.body.get('file');
      assert.equal(file.name, 'medimate-qa-synthetic.pdf');
      uploadedBytes = Buffer.from(await file.arrayBuffer());
      assert.deepEqual(uploadedBytes, makeSyntheticPdf());
      return success({ id: prescriptionId }, 201);
    }
    if (pathname.startsWith(`/api/prescriptions/${prescriptionId}`)) {
      if (!auth) return new Response(null, { status: 401 });
      if (!owner || !uploadedBytes) return new Response(null, { status: 404 });
      if (method === 'DELETE') {
        uploadedBytes = undefined;
        return new Response(null, { status: 204 });
      }
      if (pathname.endsWith('/file')) return new Response(corruptFile ? Buffer.from('wrong') : uploadedBytes, {
        headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store' },
      });
      return success({ id: prescriptionId, mime_type: 'application/pdf' });
    }
    if (pathname === '/api/ai/health-assistant') {
      if (options.headers.get('X-MediMate-AI-Consent') !== '1') return new Response(null, { status: 403 });
      if (owner) return success({ answer: 'General information', disclaimer: 'See a pharmacist', model: 'mock' });
      assert.equal(JSON.parse(options.body).message, '');
      return ++quota <= 8 ? new Response(null, { status: 422 }) : new Response(null, { status: 429, headers: { 'Retry-After': '60' } });
    }
    assert.fail(`Unexpected ${method} ${pathname}`);
  }
  return { calls, fetchImpl };
}

test('creates and cleans up synthetic fixtures, checks private bytes, ownership, consent and quota', async () => {
  const fixture = makeFixture();
  const reports = [];
  await checkSyntheticAcceptance(config, {
    ...fixture, report: (line) => reports.push(line), checkAiProvider: true, checkAiQuota: true,
  });
  assert.ok(reports.includes('PASS Cross-account file download denied (HTTP 404)'));
  assert.ok(reports.includes('PASS AI quota rejects the ninth request (HTTP 429)'));
  assert.ok(!reports.join('\n').includes(prescriptionId));
});

test('cleans up a synthetic prescription and family profile after a checksum failure', async () => {
  const fixture = makeFixture({ corruptFile: true });
  await assert.rejects(checkSyntheticAcceptance(config, { ...fixture, report: () => {} }), /Owner download matches uploaded bytes/);
  assert.deepEqual(fixture.calls.filter(({ method }) => method === 'DELETE').map(({ pathname }) => pathname), [
    `/api/prescriptions/${prescriptionId}`, `/api/patients/${patientId}`,
  ]);
});

test('rejects two tokens for the same account before creating fixtures', async () => {
  const fixture = makeFixture({ sameOwner: true });
  await assert.rejects(checkSyntheticAcceptance(config, { ...fixture, report: () => {} }), /two distinct/);
  assert.ok(fixture.calls.every(({ method }) => method === 'GET'));
});
