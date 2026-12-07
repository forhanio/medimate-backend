'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { deleteApp, getApps } = require('firebase-admin/app');

const project = 'demo-medimate-r4';
const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!/^127\.0\.0\.1:\d{2,5}$/.test(host ?? '') ||
    process.env.GCLOUD_PROJECT !== project ||
    process.env.MEDIMATE_ALLOW_DISPOSABLE_DB_TESTS !== 'true' ||
    process.env.DB_HOST !== '127.0.0.1' ||
    process.env.DB_NAME !== 'medimate_integration_test' ||
    !process.env.PRESCRIPTION_STORAGE_DIR) {
  console.error('Use the local demo Auth emulator and the disposable PostgreSQL runner.');
  process.exit(2);
}

const origin = 'http://' + host;
const syntheticPassword = 'Local-' + randomUUID();
const firebase = (operation, body) => firebaseRequest(
  '/identitytoolkit.googleapis.com/v1/accounts:' + operation + '?key=fake-key', body);
const emulator = (operation) => firebaseRequest('/emulator/v1/projects/' + project + '/' + operation);

async function firebaseRequest(path, body) {
  const response = await fetch(origin + path, {
    method: body ? 'POST' : 'GET',
    headers: body && { 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw new Error('Firebase emulator request returned HTTP ' + response.status);
  return response.json();
}

async function register() {
  const email = 'journey-' + randomUUID() + '@example.invalid';
  const account = await firebase('signUp', {
    email, password: syntheticPassword, returnSecureToken: true,
  });
  return { email, ...account };
}

async function verifyEmail(account) {
  await firebase('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken: account.idToken });
  const { oobCodes } = await emulator('oobCodes');
  const proof = oobCodes.find(item => item.email === account.email)?.oobCode;
  assert.ok(proof, 'email verification code issued');
  await firebase('update', { oobCode: proof });
  return (await firebase('signInWithPassword', {
    email: account.email, password: syntheticPassword, returnSecureToken: true,
  })).idToken;
}

// A valid one-page synthetic PDF. It contains no patient information.
function samplePdf() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R >>',
    '<< /Length 0 >>\nstream\nendstream',
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += (index + 1) + ' 0 obj\n' + object + '\nendobj\n';
    return offset.toString().padStart(10, '0') + ' 00000 n \n';
  });
  const xref = body.length;
  return Buffer.from(body + 'xref\n0 5\n0000000000 65535 f \n' + offsets.join('') +
    'trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
}

async function run() {
  const [ownerAccount, otherAccount, moderatorAccount] = await Promise.all([
    register(), register(), register(),
  ]);
  const [owner, other, moderator] = await Promise.all([
    verifyEmail(ownerAccount), verifyEmail(otherAccount), verifyEmail(moderatorAccount),
  ]);
  const phoneNumber = '+12025550184';
  const { sessionInfo } = await firebase('sendVerificationCode', { phoneNumber });
  const { verificationCodes } = await emulator('verificationCodes');
  const code = verificationCodes.find(item => item.sessionInfo === sessionInfo)?.code;
  assert.ok(code, 'fictional SMS verification code issued');
  const linked = await firebase('signInWithPhoneNumber', { idToken: owner, sessionInfo, code });
  assert.equal(linked.localId, ownerAccount.localId, 'phone links to the same verified account');

  // Force only the local storage and Emulator in this disposable process.
  Object.assign(process.env, {
    NODE_ENV: 'development',
    HOST: '127.0.0.1',
    FIREBASE_PROJECT_ID: project,
    ADMIN_FIREBASE_UIDS: moderatorAccount.localId,
    PRESCRIPTION_STORAGE_DRIVER: 'local',
    ENABLE_LOCAL_PRESCRIPTION_UPLOAD: 'true',
    FIREBASE_COMMUNITY_EVENTS_DATABASE_URL: '',
    AI_API_KEY: '',
  });
  const { pool } = require('../src/config/database');
  const app = require('../src/app');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const api = 'http://127.0.0.1:' + server.address().port + '/api';

  async function request(path, expected, { token, method = 'GET', data, form } = {}) {
    const headers = token ? { Authorization: 'Bearer ' + token } : {};
    if (data) headers['Content-Type'] = 'application/json';
    const response = await fetch(api + path, {
      method, headers, body: form ?? (data && JSON.stringify(data)),
      redirect: 'error', signal: AbortSignal.timeout(6000),
    });
    // Report only endpoint and status. Never print response data or tokens.
    const route = path.split('?')[0].replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, ':id');
    assert.equal(response.status, expected, method + ' ' + route + ' returned ' + response.status + ', expected ' + expected);
    return response;
  }

  async function json(path, expected, options) {
    return (await request(path, expected, options)).json();
  }

  async function eventStream(path, token, exercise, event) {
    const response = await request(path, 200, { token });
    assert.match(response.headers.get('Content-Type') ?? '', /^text\/event-stream/);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    async function waitFor(text) {
      while (!buffer.includes(text)) {
        const chunk = await reader.read();
        assert.equal(chunk.done, false, 'SSE disconnected before the expected event');
        buffer += decoder.decode(chunk.value, { stream: true });
      }
    }
    try {
      await waitFor('event: ready');
      await exercise();
      await waitFor('"type":"' + event + '"');
    } finally {
      await reader.cancel();
    }
  }

  try {
    // Obtain a currently unverified token; Firebase checks current account on verification.
    const early = await register();
    await json('/auth/sync', 403, { method: 'POST', token: early.idToken });
    for (const token of [owner, other, moderator]) {
      await json('/auth/sync', 200, { method: 'POST', token });
    }
    const me = await request('/auth/me', 200, { token: owner });
    assert.equal(me.headers.get('Cache-Control'), 'no-store');
    assert.equal((await me.json()).data.uid, ownerAccount.localId);
    const username = 'qa_' + randomUUID().replaceAll('-', '').slice(0, 14);
    const available = await request('/auth/username-availability?username=' + username, 200);
    assert.equal(available.headers.get('Cache-Control'), 'no-store');
    assert.equal((await available.json()).data.available, true);
    const claim = { method: 'PATCH', data: { username } };
    await json('/auth/username', 200, { ...claim, token: owner });
    assert.equal((await json('/auth/username-availability?username=' + username, 200)).data.available, false);
    await json('/auth/username', 409, { ...claim, token: other });
    console.log('PASS emulator registration, email gating, phone link, profile sync and atomic username claim');

    await json('/patients', 201, { method: 'POST', token: owner, data: {
      display_name: 'Synthetic owner profile', relationship: 'SELF', timezone: 'UTC',
    } });
    const { data: patient } = await json('/patients', 201, { method: 'POST', token: owner, data: {
      display_name: 'Synthetic family profile', relationship: 'SPOUSE', timezone: 'UTC',
    } });
    await json('/patients/' + patient.id, 404, { token: other });
    const { data: medicine } = await json('/medicines', 201, { method: 'POST', token: owner, data: {
      patient_profile_id: patient.id, name: 'Synthetic medicine fixture',
      stock_quantity: 8, stock_unit: 'tablets', refill_threshold: 2,
    } });
    await json('/medicines/' + medicine.id, 200, { method: 'PATCH', token: owner, data: {
      name: 'Updated synthetic medicine fixture',
    } });
    await json('/medicines/' + medicine.id, 404, { token: other });
    const { data: schedule } = await json('/dose-schedules', 201, { method: 'POST', token: owner, data: {
      medicine_id: medicine.id, dose_amount: 1, dose_unit: 'tablets', timezone: 'UTC',
      scheduled_time: '09:00', frequency_type: 'DAILY', start_date: '2026-11-01',
    } });
    const history = '/dose-schedules/' + schedule.id + '/dose-logs';
    const outcomes = ['TAKEN', 'MISSED', 'SKIPPED'];
    for (const [index, status] of outcomes.entries()) {
      await json(history, 201, { method: 'POST', token: owner, data: {
        status, scheduled_for: '2026-11-0' + (index + 1) + 'T09:00:00.000Z',
      } });
    }
    assert.equal((await json(history, 200, { token: owner })).data.length, 3);
    await json(history, 404, { token: other });
    const { data: report } = await json('/reports/outcomes?patient_id=' + patient.id +
      '&from=2026-11-01&to=2026-11-30', 200, { token: owner });
    assert.deepEqual([report.taken, report.missed, report.skipped], [1, 1, 1]);
    const adherence = '/reports/crystal-adherence?patient_id=' + patient.id + '&month=2026-11';
    assert.equal((await (await request(adherence, 200, { token: owner })).text()).match(/<DailyAdherence>/g).length, 30);
    await json(adherence, 404, { token: other });
    await json('/medicines/' + medicine.id + '/deactivate', 200, { method: 'PATCH', token: owner });
    console.log('PASS account isolation, family, medicine create/edit/deactivate, schedule, three outcomes and monthly export');

    const form = new FormData();
    const pdf = samplePdf();
    form.set('patient_id', patient.id);
    form.set('file', new Blob([pdf], { type: 'application/pdf' }), 'synthetic.pdf');
    const { data: record } = await json('/prescriptions', 201, { method: 'POST', token: owner, form });
    const prescription = '/prescriptions/' + record.id;
    const file = await request(prescription + '/file', 200, { token: owner });
    assert.equal(file.headers.get('Cache-Control'), 'no-store');
    assert.ok(pdf.equals(Buffer.from(await file.arrayBuffer())), 'synthetic PDF downloads byte-for-byte');
    await json(prescription + '/file', 404, { token: other });
    await json(prescription, 404, { token: other, method: 'DELETE' });
    await request(prescription, 204, { token: owner, method: 'DELETE' });
    await json(prescription + '/file', 404, { token: owner });
    console.log('PASS synthetic prescription upload, byte-identical download, owner isolation and deletion (local storage)');

    const post = { method: 'POST', token: owner, data: {
      title: 'Synthetic discussion', content: 'Local acceptance fixture',
    } };
    const { data: entry } = await json('/community/posts', 201, post);
    await json('/community/posts', 201, post);
    const first = (await json('/community/posts?limit=1&offset=0', 200, { token: other })).data;
    const second = (await json('/community/posts?limit=1&offset=1', 200, { token: other })).data;
    assert.equal(first.length, 1);
    assert.equal(second.length, 1);
    assert.notEqual(first[0].id, second[0].id);
    const community = '/community/posts/' + entry.id;
    await eventStream(community + '/events', owner, () => json(community + '/comments', 201, {
      method: 'POST', token: other, data: { content: 'Synthetic reply' },
    }), 'comment');
    for (const reaction_type of ['LIKE', 'DISLIKE']) {
      await eventStream(community + '/events', owner, () => json(community + '/reaction', 200, {
        method: 'POST', token: other, data: { reaction_type },
      }), 'reaction');
    }
    const pharmacy = (await pool.query('INSERT INTO public.pharmacies(name,address) VALUES ($1,$2) RETURNING id',
      ['Synthetic QA Pharmacy', 'Synthetic address'])).rows[0];
    assert.ok((await json('/pharmacies?search=Synthetic', 200)).data.some(item => item.id === pharmacy.id));
    const pharmacyPath = '/pharmacies/' + pharmacy.id;
    const rating = { method: 'POST', token: other, data: { rating: 4 } };
    await eventStream(pharmacyPath + '/rating-events', owner, () => json(pharmacyPath + '/reviews', 201, rating), 'rating');
    await json(pharmacyPath + '/reviews', 409, rating);
    console.log('PASS paginated community, cross-session comment/reaction SSE and searchable pharmacy with rating SSE');

    const graph = { method: 'POST', data: { query: '{ patients { id } }' } };
    assert.ok((await json('/graphql', 200, { ...graph, token: owner })).data.patients.some(item => item.id === patient.id));
    assert.deepEqual((await json('/graphql', 200, { ...graph, token: other })).data.patients, []);
    await json('/admin/overview', 403, { token: other });
    await json('/admin/overview', 200, { token: moderator });
    const visibility = { method: 'PUT', data: { status: 'HIDDEN', note: 'Synthetic moderation fixture' } };
    await json('/admin/content/POST/' + entry.id + '/visibility', 403, { ...visibility, token: owner });
    await json('/admin/content/POST/' + entry.id + '/visibility', 200, { ...visibility, token: moderator });
    await json(community, 404, { token: owner });
    const device = { method: 'POST', data: { token: 'synthetic-' + randomUUID() } };
    await request('/notifications/device', 204, { ...device, token: owner });
    await json('/notifications/device', 409, { ...device, token: other });
    await request('/notifications/device/remove', 204, { ...device, token: other });
    await json('/notifications/device', 409, { ...device, token: other });
    await request('/notifications/device/remove', 204, { ...device, token: owner });
    await request('/notifications/device', 204, { ...device, token: other });
    console.log('PASS owner-bound FCM registration/removal (synthetic identifier; no push sent)');
    await json('/auth/me', 401);
    const signInAgain = await firebase('signInWithPassword', {
      email: ownerAccount.email, password: syntheticPassword, returnSecureToken: true,
    });
    const signedIn = await json('/auth/me', 200, { token: signInAgain.idToken });
    assert.equal(signedIn.data.uid, ownerAccount.localId);
    console.log('PASS GraphQL owner binding, authorized moderation and authenticated re-login');
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await pool.end();
  }
}

run().catch(error => {
  const safe = error.code === 'ERR_ASSERTION' ? error.message.split('\n')[0] : error.name;
  console.error('FAIL Local acceptance:', safe);
  process.exitCode = 1;
}).finally(() => Promise.all(getApps().map(deleteApp)));
