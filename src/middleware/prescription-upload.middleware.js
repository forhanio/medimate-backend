'use strict';

const multer = require('multer');

const {
  MAX_FILE_BYTES,
} = require('../storage/local-prescription-storage');

const {
  validatePrescriptionFile,
} = require('../validators/prescription-file.validator');

const {
  prescriptionIdSchema,
  internalPrescriptionMetadataSchema,
} = require('../validators/prescription.validator');

const parser = multer({
  storage: multer.memoryStorage(),
  preservePath: false,
  limits: {
    fileSize: MAX_FILE_BYTES,
    files: 1,
    fields: 2,
    parts: 3,
    fieldSize: 512,
    fieldNameSize: 40,
    headerPairs: 32,
    fieldNestingDepth: 0,
    fieldArrayIndexLimit: 0,
  },
}).single('file');

function sendError(res, status, message) {
  return res.status(status).json({
    success: false,
    message,
  });
}

function parsePrescriptionUpload(req, res, next) {
  if (!req.is('multipart/form-data')) {
    return sendError(
      res,
      415,
      'Multipart form data is required'
    );
  }

  parser(req, res, (error) => {
    if (error) {
      if (error instanceof multer.MulterError) {
        const status = error.code === 'LIMIT_FILE_SIZE'
          ? 413
          : 400;

        return sendError(
          res,
          status,
          status === 413
            ? 'Prescription file exceeds 10 MiB'
            : 'Invalid prescription upload form'
        );
      }

      return sendError(
        res,
        400,
        'Invalid multipart request'
      );
    }

    if (!req.file || !Buffer.isBuffer(req.file.buffer)) {
      return sendError(
        res,
        400,
        'Exactly one prescription file is required'
      );
    }

    const fields = req.body ?? {};
    const keys = Object.keys(fields);

    if (
      keys.some((key) =>
        key !== 'patient_id' &&
        key !== 'prescription_date'
      )
    ) {
      return sendError(
        res,
        400,
        'Unexpected prescription form field'
      );
    }

    const patient = prescriptionIdSchema.safeParse(
      fields.patient_id
    );

    if (!patient.success) {
      return sendError(
        res,
        400,
        'Invalid patient ID'
      );
    }

    const metadata =
      internalPrescriptionMetadataSchema.pick({
        original_filename: true,
        prescription_date: true,
      }).safeParse({
        original_filename: req.file.originalname,
        prescription_date:
          fields.prescription_date === undefined
            ? null
            : fields.prescription_date,
      });

    if (!metadata.success) {
      return sendError(
        res,
        400,
        'Invalid prescription metadata'
      );
    }

    let validatedFile;

    try {
      validatedFile = validatePrescriptionFile(
        req.file.buffer,
        {
          declaredMimeType: req.file.mimetype,
        }
      );
    } catch (_) {
      return sendError(
        res,
        422,
        'Invalid or unsupported prescription file'
      );
    }

    req.prescriptionUpload = Object.freeze({
      patientId: patient.data,
      prescriptionDate:
        metadata.data.prescription_date ?? null,
      originalFilename:
        metadata.data.original_filename ?? null,
      mimeType: validatedFile.mimeType,
      size: validatedFile.size,
      buffer: req.file.buffer,
    });

    return next();
  });
}

module.exports = {
  parsePrescriptionUpload,
};
