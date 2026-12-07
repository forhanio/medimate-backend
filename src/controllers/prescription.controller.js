'use strict';

const {
  findUserByFirebaseUid,
} = require('../repositories/user.repository');

const {
  findPatientByIdForUser,
} = require('../repositories/patient.repository');

const prescriptionRepository =
  require('../repositories/prescription.repository');

const {
  createConfiguredPrescriptionStorage,
} = require('../config/prescription-storage');

const {
  validatePrescriptionFile,
} = require('../validators/prescription-file.validator');

const {
  prescriptionIdSchema,
  listPrescriptionQuerySchema,
  toPublicPrescription,
} = require('../validators/prescription.validator');

function createPrescriptionController({
  findUser = findUserByFirebaseUid,
  findPatient = findPatientByIdForUser,
  repository = prescriptionRepository,
  storage,
} = {}) {
  function notFound(res) {
    return res.status(404).json({
      success: false,
      message: 'Prescription or patient not found',
    });
  }

  function validate(schema, value, res, message) {
    const result = schema.safeParse(value);

    if (!result.success) {
      res.status(400).json({
        success: false,
        message,
        errors: result.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      });

      return null;
    }

    return result.data;
  }

  async function withOwner(req, res, action) {
    try {
      const user = await findUser(req.auth.uid);

      if (!user) {
        return res.status(409).json({
          success: false,
          message:
            'Synchronize your account before managing prescriptions',
        });
      }

      return await action(user.id);
    } catch (_) {
      // Never disclose SQL errors, storage keys,
      // Firebase identifiers or internal exception messages.
      return res.status(503).json({
        success: false,
        message: 'Prescription service unavailable',
      });
    }
  }

  async function list(req, res) {
    const input = validate(
      listPrescriptionQuerySchema,
      req.query,
      res,
      'Invalid prescription list query'
    );

    if (!input) return;

    return withOwner(req, res, async (userId) => {
      const patient = await findPatient(
        input.patient_id,
        userId
      );

      if (!patient) return notFound(res);

      const prescriptions =
        await repository.listPrescriptionsForPatient(
          input.patient_id,
          userId
        );

      return res.status(200).json({
        success: true,
        data: prescriptions.map(toPublicPrescription),
      });
    });
  }

  async function getById(req, res) {
    const id = validate(
      prescriptionIdSchema,
      req.params.id,
      res,
      'Invalid prescription ID'
    );

    if (!id) return;

    return withOwner(req, res, async (userId) => {
      const prescription =
        await repository.findPrescriptionByIdForUser(
          id,
          userId
        );

      if (!prescription) return notFound(res);

      return res.status(200).json({
        success: true,
        data: toPublicPrescription(prescription),
      });
    });
  }


  async function remove(req, res) {
    const id = validate(prescriptionIdSchema, req.params.id, res, 'Invalid prescription ID');
    if (!id) return;

    return withOwner(req, res, async (userId) => {
      if (!await repository.deletePrescriptionForUser(id, userId)) {
        return notFound(res);
      }
      return res.status(204).end();
    });
  }

  async function getFile(req, res) {
    res.set('Cache-Control', 'no-store');
    res.set('X-Content-Type-Options', 'nosniff');

    const id = validate(
      prescriptionIdSchema,
      req.params.id,
      res,
      'Invalid prescription ID'
    );

    if (!id) return;

    return withOwner(req, res, async (userId) => {
      const prescription =
        await repository.findPrescriptionByIdForUser(
          id,
          userId
        );

      if (!prescription) return notFound(res);

      const allowedMimeTypes = new Set([
        'application/pdf',
        'image/jpeg',
        'image/png',
      ]);

      if (!allowedMimeTypes.has(prescription.mime_type)) {
        throw new Error('Unexpected prescription MIME type');
      }

      // Instantiate storage only after ownership succeeds.
      // This also keeps the endpoint dependency-injectable.
      const fileStorage =
        storage ?? createConfiguredPrescriptionStorage();

      let bytes;

      try {
        bytes = await fileStorage.read(
          prescription.file_key
        );
      } catch (error) {
        if (error?.code === 'ENOENT') {
          return notFound(res);
        }

        // Other storage errors are sanitized by withOwner().
        throw error;
      }

      const expectedSize = Number(
        prescription.file_size_bytes
      );

      if (
        !Buffer.isBuffer(bytes) ||
        !Number.isSafeInteger(expectedSize) ||
        expectedSize <= 0 ||
        bytes.length !== expectedSize
      ) {
        throw new Error('Prescription file integrity mismatch');
      }

      // Validate stored bytes against declared MIME before sending.
      validatePrescriptionFile(bytes, {
        declaredMimeType: prescription.mime_type,
      });

      const originalName =
        prescription.original_filename;

      const safeName =
        typeof originalName === 'string' &&
        originalName.length <= 255 &&
        !/[/\\\x00-\x1f\x7f]/.test(originalName)
          ? originalName
          : 'prescription';

      const encodedName = encodeURIComponent(safeName)
        .replace(/['()*]/g, (char) =>
          '%' + char.charCodeAt(0)
            .toString(16).toUpperCase()
        );

      res.set('Content-Type', prescription.mime_type);
      res.set(
        'Content-Disposition',
        'inline; filename="prescription"; ' +
          "filename*=UTF-8''" + encodedName
      );
      res.set('Content-Length', String(bytes.length));

      return res.status(200).send(bytes);
    });
  }

  return Object.freeze({
    list,
    getById,
    getFile,
    remove,
  });
}

module.exports = {
  createPrescriptionController,
};
