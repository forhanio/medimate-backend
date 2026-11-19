'use strict';

const {
  PrescriptionUploadError,
} = require('../services/prescription-upload.service');

function createPrescriptionUploadController({ service } = {}) {
  if (!service || typeof service.upload !== 'function') {
    throw new TypeError(
      'Prescription upload service is required'
    );
  }

  async function upload(req, res) {
    if (
      !req.auth ||
      typeof req.auth.uid !== 'string' ||
      !req.auth.uid.trim()
    ) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
    }

    if (!req.prescriptionUpload) {
      return res.status(400).json({
        success: false,
        message: 'Valid prescription upload is required',
      });
    }

    try {
      const created = await service.upload({
        firebaseUid: req.auth.uid,
        upload: req.prescriptionUpload,
      });

      return res.status(201).json({
        success: true,
        data: created,
      });
    } catch (error) {
      if (error instanceof PrescriptionUploadError) {
        const messages = {
          INVALID_UPLOAD: 'Invalid prescription upload',
          ACCOUNT_NOT_SYNCHRONIZED:
            'Synchronize your account before managing prescriptions',
          PATIENT_NOT_FOUND: 'Patient not found',
          ORPHAN_CLEANUP_FAILED:
            'Prescription service unavailable',
          PRESCRIPTION_UPLOAD_FAILED:
            'Prescription service unavailable',
        };

        const status =
          [400, 404, 409, 503].includes(error.statusCode)
            ? error.statusCode
            : 503;

        return res.status(status).json({
          success: false,
          message:
            messages[error.code] ??
            'Prescription service unavailable',
        });
      }

      // Unexpected errors must not expose private details.
      return res.status(503).json({
        success: false,
        message: 'Prescription service unavailable',
      });
    }
  }

  return Object.freeze({ upload });
}

module.exports = {
  createPrescriptionUploadController,
};
