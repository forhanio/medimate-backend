'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');

const project = 'demo-medimate-r4';
const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!/^127\.0\.0\.1:\d{2,5}$/.test(host ?? '') ||
    process.env.GCLOUD_PROJECT !== project) {
  console.error('Run only against the local demo-medimate-r4 Auth emulator.');
  process.exit(2);
}

const origin = `http://${host}`;
const app = initializeApp({ projectId: project });
const rest = (route, data) => request(`/identitytoolkit.googleapis.com/v1/accounts:${route}?key=fake-key`, data);
const emulator = route => request(`/emulator/v1/projects/${project}/${route}`);

async function request(route, data) {
  const response = await fetch(origin + route, {
    ...(data ? {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    } : {}),
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`emulator ${route.split('?')[0]} returned HTTP ${response.status}`);
  return response.json();
}

async function run() {
  const email = `medimate-fixture-${randomUUID()}@example.invalid`;
  const password = `Synthetic-${randomUUID()}`;
  const raw = await rest('signUp', { email, password, returnSecureToken: true });
  assert.equal((await getAuth(app).verifyIdToken(raw.idToken)).email_verified, false);
  await rest('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken: raw.idToken });
  const { oobCodes } = await emulator('oobCodes');
  const { oobCode } = oobCodes.find(code => code.email === email);
  assert.ok(oobCode);
  await rest('update', { oobCode });
  const signedIn = await rest('signInWithPassword', { email, password, returnSecureToken: true });
  const verified = await getAuth(app).verifyIdToken(signedIn.idToken);
  assert.equal(verified.email_verified, true);
  assert.ok(verified.uid === raw.localId);
  console.log('PASS Firebase Auth emulator email registration, code and refreshed verified JWT');

  const phoneNumber = '+12025550184';
  const { sessionInfo } = await rest('sendVerificationCode', { phoneNumber });
  const { verificationCodes } = await emulator('verificationCodes');
  const code = verificationCodes.find(item => item.sessionInfo === sessionInfo)?.code;
  assert.ok(code);
  const linked = await rest('signInWithPhoneNumber', { idToken: signedIn.idToken, sessionInfo, code });
  const user = await getAuth(app).getUser(verified.uid);
  assert.ok(linked.localId === verified.uid && user.phoneNumber === phoneNumber && user.emailVerified);
  console.log('PASS Firebase Auth emulator phone OTP links to the same verified UID');
}

run().catch(error => {
  const message = error.message.startsWith('emulator ') ? error.message : error.name;
  console.error('FAIL Firebase Auth emulator contract:', message);
  process.exitCode = 1;
}).finally(() => deleteApp(app));
