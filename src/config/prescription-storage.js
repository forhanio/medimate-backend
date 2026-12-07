'use strict';

const {
  createLocalPrescriptionStorage,
} = require('../storage/local-prescription-storage');
const {
  CLOUD_KEY_PATTERN,
  createSupabasePrescriptionStorage,
} = require('../storage/supabase-prescription-storage');

function createConfiguredPrescriptionStorage({
  env = process.env,
  directory = env.PRESCRIPTION_STORAGE_DIR,
  projectDirectory = process.cwd(),
  fetchImpl,
} = {}) {
  const driver = env.PRESCRIPTION_STORAGE_DRIVER || 'local';
  if (!['local', 'supabase'].includes(driver)) {
    throw new Error('Invalid prescription storage driver');
  }
  if (['production', 'staging'].includes(env.NODE_ENV) &&
      env.ENABLE_PRESCRIPTION_UPLOAD === 'true' &&
      !env.PRESCRIPTION_STORAGE_DRIVER) {
    throw new Error('A durable prescription storage driver must be configured explicitly');
  }

  const local = () => createLocalPrescriptionStorage({ directory, projectDirectory });
  if (driver === 'local') return local();

  const cloud = createSupabasePrescriptionStorage({
    projectUrl: env.SUPABASE_STORAGE_URL,
    bucket: env.SUPABASE_STORAGE_BUCKET,
    secretKey: env.SUPABASE_STORAGE_SECRET_KEY,
    fetchImpl,
  });
  const forKey = (key) => CLOUD_KEY_PATTERN.test(key) ? cloud : local();
  return Object.freeze({
    ensureReady: cloud.ensureReady,
    save: cloud.save,
    read: (key) => forKey(key).read(key),
    remove: (key) => forKey(key).remove(key),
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
