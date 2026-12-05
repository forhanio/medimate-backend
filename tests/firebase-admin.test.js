const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
  getFirebaseApp,
  getFirebaseAuth,
} = require('../src/config/firebase-admin');

test('Firebase Admin configuration requires a project ID', () => {
  const previous = process.env.FIREBASE_PROJECT_ID;

  try {
    delete process.env.FIREBASE_PROJECT_ID;

    assert.throws(
      () => getFirebaseApp(),
      /FIREBASE_PROJECT_ID environment variable is required/
    );
  } finally {
    if (previous === undefined) {
      delete process.env.FIREBASE_PROJECT_ID;
    } else {
      process.env.FIREBASE_PROJECT_ID = previous;
    }
  }
});

test('Firebase Admin initializes for MediMate development project', () => {
  const previous = process.env.FIREBASE_PROJECT_ID;

  try {
    process.env.FIREBASE_PROJECT_ID = 'medimate-dev-forhan';

    const app = getFirebaseApp();

    assert.equal(
      app.options.projectId,
      'medimate-dev-forhan'
    );

    assert.equal(getFirebaseApp(), app);
    assert.equal(getFirebaseAuth().app, app);
  } finally {
    if (previous === undefined) {
      delete process.env.FIREBASE_PROJECT_ID;
    } else {
      process.env.FIREBASE_PROJECT_ID = previous;
    }
  }
});

test('Firebase Admin refuses to reuse an app configured for another project', () => {
  const previous = process.env.FIREBASE_PROJECT_ID;

  try {
    process.env.FIREBASE_PROJECT_ID = 'medimate-staging-forhan';

    assert.throws(
      () => getFirebaseApp(),
      /Existing Firebase Admin app uses a different project/
    );
  } finally {
    if (previous === undefined) {
      delete process.env.FIREBASE_PROJECT_ID;
    } else {
      process.env.FIREBASE_PROJECT_ID = previous;
    }
  }
});
