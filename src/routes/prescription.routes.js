'use strict';

const express = require('express');

const {
  requireAuth,
} = require('../middleware/auth.middleware');

const {
  createPrescriptionController,
} = require('../controllers/prescription.controller');

const {
  createPrescriptionUploadController,
} = require('../controllers/prescription-upload.controller');

const {
  parsePrescriptionUpload,
} = require('../middleware/prescription-upload.middleware');

const {
  createPrescriptionUploadLimiter,
} = require('../middleware/prescription-upload-limit.middleware');

const {
  createPrescriptionUploadService,
} = require('../services/prescription-upload.service');

const {
  createConfiguredPrescriptionStorage,
} = require('../config/prescription-storage');

const {
  isPrescriptionUploadEnabled,
} = require('../config/prescription-upload-feature');

function createPrescriptionRouter({
  authMiddleware = requireAuth,
  findUser,
  findPatient,
  repository,
  uploadEnabled = isPrescriptionUploadEnabled(),
  uploadService,
  uploadLimiter,
  storage,
} = {}) {
  const router = express.Router();

  const controller = createPrescriptionController({
    findUser,
    findPatient,
    repository,
    storage,
  });

  // SECURE_PRESCRIPTION_FILE_CACHE:
  // Set privacy headers before Firebase authentication.
  // Applies only to GET /:id/file, including 401/403 responses.
  router.use((req, res, next) => {
    if (
      req.method === 'GET' &&
      /^\/[^/]+\/file\/?$/.test(req.path)
    ) {
      res.set('Cache-Control', 'no-store');
      res.set('X-Content-Type-Options', 'nosniff');
    }

    next();
  });

  router.use(authMiddleware);

  router.get('/', controller.list);
  router.get('/:id', controller.getById);
  router.get('/:id/file', controller.getFile);

  // Upload routes stay absent unless the environment-specific
  // feature flag and its storage prerequisites are configured.
  if (uploadEnabled === true) {
    const service = uploadService ??
      createPrescriptionUploadService({
        storage: createConfiguredPrescriptionStorage(),
      });

    const uploadController =
      createPrescriptionUploadController({
        service,
      });

    router.post(
      '/',
      uploadLimiter ??
        createPrescriptionUploadLimiter({
          maxConcurrent: 2,
        }),
      parsePrescriptionUpload,
      uploadController.upload
    );
  }

  return router;
}

module.exports = {
  prescriptionRoutes: createPrescriptionRouter(),
  createPrescriptionRouter,
};
