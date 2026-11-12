'use strict';

const {
  findUserByFirebaseUid,
} = require('../repositories/user.repository');

const medicineRepository = require('../repositories/medicine.repository');

const {
  medicineIdSchema,
  createMedicineSchema,
  updateMedicineSchema,
  listMedicinesQuerySchema,
} = require('../validators/medicine.validator');

const {
  findPatientByIdForUser,
} = require('../repositories/patient.repository');

function createMedicineController({
  findUser = findUserByFirebaseUid,
  repository = medicineRepository,
  findPatient = findPatientByIdForUser,
} = {}) {
  async function withOwner(req, res, action) {
    try {
      const user = await findUser(req.auth.uid);

      if (!user) {
        return res.status(409).json({
          success: false,
          message: 'Synchronize your account before managing medicines',
        });
      }

      return await action(user.id);
    } catch (error) {
      if (error?.code === '23505') {
        return res.status(409).json({
          success: false,
          message: 'Medicine conflicts with an existing record',
        });
      }

      if (
        ['23502', '23503', '23514', '22003', '22001']
          .includes(error?.code)
      ) {
        return res.status(422).json({
          success: false,
          message: 'Medicine violates a database constraint',
        });
      }

      return res.status(503).json({
        success: false,
        message: 'Medicine service unavailable',
      });
    }
  }

  function validate(schema, value, res, message, status = 422) {
    const result = schema.safeParse(value);

    if (!result.success) {
      res.status(status).json({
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

  function validateMedicineId(req, res) {
    return validate(
      medicineIdSchema,
      req.params.id,
      res,
      'Invalid medicine ID',
      400
    );
  }

  function notFound(res) {
    return res.status(404).json({
      success: false,
      message: 'Medicine or patient not found',
    });
  }

  async function create(req, res) {
    const data = validate(
      createMedicineSchema,
      req.body,
      res,
      'Invalid medicine data'
    );
    if (!data) return;

    return withOwner(req, res, async (userId) => {
      const medicine = await repository.createMedicine(userId, data);

      if (!medicine) return notFound(res);

      return res.status(201).json({
        success: true,
        message: 'Medicine created',
        data: medicine,
      });
    });
  }

  async function list(req, res) {
    const input = validate(
      listMedicinesQuerySchema,
      req.query,
      res,
      'Invalid medicine list query',
      400
    );
    if (!input) return;

    return withOwner(req, res, async (userId) => {
      // Distinguish an owned patient with no medicines
      // from a nonexistent or inaccessible patient.
      const patient = await findPatient(
        input.patient_id,
        userId
      );

      if (!patient) return notFound(res);

      const medicines = await repository.listMedicinesForPatient(
        input.patient_id,
        userId
      );

      return res.status(200).json({
        success: true,
        data: medicines,
      });
    });
  }

  async function getById(req, res) {
    const id = validateMedicineId(req, res);
    if (!id) return;

    return withOwner(req, res, async (userId) => {
      const medicine = await repository.findMedicineByIdForUser(
        id,
        userId
      );

      if (!medicine) return notFound(res);

      return res.status(200).json({
        success: true,
        data: medicine,
      });
    });
  }

  async function update(req, res) {
    const id = validateMedicineId(req, res);
    if (!id) return;

    const data = validate(
      updateMedicineSchema,
      req.body,
      res,
      'Invalid medicine update'
    );
    if (!data) return;

    return withOwner(req, res, async (userId) => {
      const medicine = await repository.updateMedicineForUser(
        id,
        userId,
        data
      );

      if (!medicine) return notFound(res);

      return res.status(200).json({
        success: true,
        message: 'Medicine updated',
        data: medicine,
      });
    });
  }

  async function deactivate(req, res) {
    const id = validateMedicineId(req, res);
    if (!id) return;

    return withOwner(req, res, async (userId) => {
      const medicine = await repository.deactivateMedicineForUser(
        id,
        userId
      );

      if (!medicine) return notFound(res);

      return res.status(200).json({
        success: true,
        message: 'Medicine deactivated',
        data: medicine,
      });
    });
  }

  return {
    create,
    list,
    getById,
    update,
    deactivate,
  };
}

module.exports = {
  createMedicineController,
};
