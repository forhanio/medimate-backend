const {
  initializeApp,
  getApp,
  getApps,
  applicationDefault,
} = require('firebase-admin/app');

const { getAuth } = require('firebase-admin/auth');

const getFirebaseApp = () => {
  const projectId = process.env.FIREBASE_PROJECT_ID;

  if (!projectId || !projectId.trim()) {
    throw new Error(
      'FIREBASE_PROJECT_ID environment variable is required'
    );
  }

  if (getApps().length > 0) {
    const app = getApp();

    if (app.options.projectId !== projectId) {
      throw new Error(
        'Existing Firebase Admin app uses a different project'
      );
    }

    return app;
  }

  return initializeApp({
    credential: applicationDefault(),
    projectId,
  });
};

const getFirebaseAuth = () => getAuth(getFirebaseApp());

module.exports = {
  getFirebaseApp,
  getFirebaseAuth,
};
