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
  prescriptionIdSchema,
  listPrescriptionQuerySchema,
  toPublicPrescription,
} = require('../validators/prescription.validator');

function createPrescriptionController({
  findUser = findUserByFirebaseUid,
  findPatient = findPatientByIdForUser,
  repository = prescriptionRepository,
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

  return Object.freeze({
    list,
    getById,
  });
}

module.exports = {
  createPrescriptionController,
};
