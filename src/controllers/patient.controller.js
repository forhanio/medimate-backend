'use strict';

const {
  findUserByFirebaseUid,
} = require('../repositories/user.repository');

const patientRepository = require('../repositories/patient.repository');

const {
  createPatientSchema,
  updatePatientSchema,
  patientIdSchema,
} = require('../validators/patient.validator');

function createPatientController({
  findUser = findUserByFirebaseUid,
  repository = patientRepository,
} = {}) {
  async function withOwner(req, res, action) {
    try {
      const user = await findUser(req.auth.uid);

      if (!user) {
        return res.status(409).json({
          success: false,
          message: 'Synchronize your account before managing patients',
        });
      }

      return await action(user.id);
    } catch (error) {
      if (error?.code === '23505') {
        return res.status(409).json({
          success: false,
          message: 'Patient profile conflicts with an existing profile',
        });
      }

      if (error?.code === '23503') {
        return res.status(409).json({
          success: false,
          message: 'Patient profile conflicts with related medical records',
        });
      }

      if (
        error?.code === '23514' ||
        error?.code === '23502'
      ) {
        return res.status(422).json({
          success: false,
          message: 'Patient profile violates a database constraint',
        });
      }

      // Never reveal medical records or internal SQL errors.
      return res.status(503).json({
        success: false,
        message: 'Patient profile service unavailable',
      });
    }
  }

  function validateBody(schema, req, res) {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      res.status(422).json({
        success: false,
        message: 'Invalid patient profile data',
        errors: result.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      });

      return null;
    }

    return result.data;
  }

  function validateId(req, res) {
    const result = patientIdSchema.safeParse(req.params.id);

    if (!result.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid patient ID',
      });

      return null;
    }

    return result.data;
  }

  async function create(req, res) {
    const data = validateBody(createPatientSchema, req, res);
    if (!data) return;

    return withOwner(req, res, async (userId) => {
      const patient = await repository.createPatient(userId, data);

      return res.status(201).json({
        success: true,
        message: 'Patient profile created',
        data: patient,
      });
    });
  }

  async function list(req, res) {
    return withOwner(req, res, async (userId) => {
      const patients = await repository.listPatientsByUserId(userId);

      return res.status(200).json({
        success: true,
        data: patients,
      });
    });
  }

  async function getById(req, res) {
    const id = validateId(req, res);
    if (!id) return;

    return withOwner(req, res, async (userId) => {
      const patient = await repository.findPatientByIdForUser(
        id,
        userId
      );

      if (!patient) {
        return res.status(404).json({
          success: false,
          message: 'Patient profile not found',
        });
      }

      return res.status(200).json({
        success: true,
        data: patient,
      });
    });
  }

  async function update(req, res) {
    const id = validateId(req, res);
    if (!id) return;

    const data = validateBody(updatePatientSchema, req, res);
    if (!data) return;

    return withOwner(req, res, async (userId) => {
      const patient = await repository.updatePatientForUser(
        id,
        userId,
        data
      );

      if (!patient) {
        return res.status(404).json({
          success: false,
          message: 'Patient profile not found',
        });
      }

      return res.status(200).json({
        success: true,
        message: 'Patient profile updated',
        data: patient,
      });
    });
  }

  async function removeFamilyMember(req, res) {
    const id = validateId(req, res);
    if (!id) return;

    return withOwner(req, res, async (userId) => {
      const deleted = await repository.deleteFamilyPatientForUser(
        id,
        userId
      );

      if (!deleted) {
        return res.status(404).json({
          success: false,
          message: 'Family profile not found',
        });
      }

      return res.status(200).json({
        success: true,
        message: 'Family profile deleted',
        data: { id: deleted.id },
      });
    });
  }

  return {
    create,
    list,
    getById,
    update,
    removeFamilyMember,
  };
}

module.exports = {
  createPatientController,
};
