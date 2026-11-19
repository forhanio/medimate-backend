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
  isLocalPrescriptionUploadEnabled,
} = require('../config/prescription-upload-feature');

function createPrescriptionRouter({
  authMiddleware = requireAuth,
  findUser,
  findPatient,
  repository,
  uploadEnabled = isLocalPrescriptionUploadEnabled(),
  uploadService,
  uploadLimiter,
} = {}) {
  const router = express.Router();

  const controller = createPrescriptionController({
    findUser,
    findPatient,
    repository,
  });

  router.use(authMiddleware);

  router.get('/', controller.list);
  router.get('/:id', controller.getById);

  // Default disabled. Only explicitly enabled local
  // development instances register this route.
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
