'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { checkStagingApi, stagingConfig } = require('../scripts/check-staging-api');

const origin = 'https://staging.example.invalid';

test('stops authenticated checks if the deployment trusts a development token', async () => {
  assert.throws(() => stagingConfig({ MEDIMATE_STAGING_URL: origin + '?key=secret' }));
  const messages = [];
  const config = stagingConfig({
    MEDIMATE_STAGING_URL: origin,
    MEDIMATE_QA_DEV_TOKEN: 'dev.synthetic.token',
    MEDIMATE_QA_OWNER_TOKEN: 'owner.synthetic.token',
  });
  const ok = await checkStagingApi(config, {
    report: (message) => messages.push(message),
    fetchImpl: async (url, options) => {
      assert.equal(url.origin, origin);
      assert.equal(options.method, 'GET');
      assert.equal(options.redirect, 'error');
      if (url.pathname === '/api/health') return Response.json({ success: true });
      if (url.pathname === '/api/auth/me') {
        assert.equal(options.headers.Authorization, 'Bearer dev.synthetic.token');
        return Response.json({ unexpected: 'sensitive-response' });
      }
      const protectedPath = /\/api\/(admin|prescriptions|community)\b/.test(url.pathname);
      return new Response(null, { status: protectedPath ? 401 : 200 });
    },
  });
  assert.equal(ok, false);
  assert.ok(messages.includes('FAIL Development Firebase token rejected (HTTP 200)'));
  assert.doesNotMatch(messages.join('\n'), /synthetic\.token|sensitive-response|Staging owner Firebase sign-in/);
});

test('checks prescription bytes and cross-account denial without reporting the fixture', async () => {
  const bytes = Buffer.from('%PDF-1.4\n%%EOF');
  const id = 'c86b9380-ceb4-45c2-876c-243494d7d30e';
  const messages = [];
  const config = stagingConfig({
    MEDIMATE_STAGING_URL: origin,
    MEDIMATE_QA_OWNER_TOKEN: 'owner.synthetic.token',
    MEDIMATE_QA_OTHER_TOKEN: 'other.synthetic.token',
    MEDIMATE_QA_PRESCRIPTION_ID: id,
    MEDIMATE_QA_PRESCRIPTION_SHA256: createHash('sha256').update(bytes).digest('hex'),
  });
  const ok = await checkStagingApi(config, {
    report: (message) => messages.push(message),
    fetchImpl: async (url, options) => {
      if (url.pathname === '/api/health') return Response.json({ success: true });
      if (url.pathname.endsWith('/file')) {
        if (options.headers.Authorization === 'Bearer owner.synthetic.token') {
          return new Response(bytes, { headers: { 'Cache-Control': 'no-store' } });
        }
        return new Response(null, { status: 404 });
      }
      if (url.pathname === '/api/admin/overview' && options.headers.Authorization) {
        return new Response(null, { status: 403 });
      }
      const protectedPath = /\/api\/(admin|prescriptions|community)\b/.test(url.pathname);
      return new Response(null, { status: protectedPath && !options.headers.Authorization ? 401 : 200 });
    },
  });
  assert.equal(ok, true);
  assert.ok(messages.includes('PASS Prescription denied to another owner (HTTP 404)'));
  assert.ok(messages.some((message) => message.startsWith('PASS Prescription fixture survives')));
  assert.ok(!messages.join('\n').includes(id));
});
