'use strict';

const {
  createLocalPrescriptionStorage,
} = require('../storage/local-prescription-storage');

function createConfiguredPrescriptionStorage({
  directory = process.env.PRESCRIPTION_STORAGE_DIR,
  projectDirectory = process.cwd(),
} = {}) {
  return createLocalPrescriptionStorage({
    directory,
    projectDirectory,
  });
}

async function checkPrescriptionStorageReady(options) {
  const storage = createConfiguredPrescriptionStorage(
    options
  );

  await storage.ensureReady();

  return storage;
}

module.exports = {
  createConfiguredPrescriptionStorage,
  checkPrescriptionStorageReady,
};
