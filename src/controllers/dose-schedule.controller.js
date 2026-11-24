'use strict';

const {
  findUserByFirebaseUid,
} = require('../repositories/user.repository');

const medicineRepository = require(
  '../repositories/medicine.repository'
);

const scheduleRepository = require(
  '../repositories/dose-schedule.repository'
);

const {
  doseScheduleIdSchema,
  createDoseScheduleSchema,
  updateDoseScheduleSchema,
  listDoseSchedulesQuerySchema,
} = require('../validators/dose-schedule.validator');

function createDoseScheduleController({
  findUser = findUserByFirebaseUid,
  medicines = medicineRepository,
  schedules = scheduleRepository,
} = {}) {
  function invalid(res, message, result, status = 422) {
    return res.status(status).json({
      success: false,
      message,
      errors: result.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }

  function notFound(res) {
    return res.status(404).json({
      success: false,
      message: 'Dose schedule or medicine not found',
    });
  }

  async function withOwner(req, res, action) {
    try {
      const uid = req.auth?.uid;

      if (typeof uid !== 'string' || !uid.trim()) {
        return res.status(401).json({
          success: false,
          message: 'Authentication required',
        });
      }

      const user = await findUser(uid);

      if (!user) {
        return res.status(409).json({
          success: false,
          message: 'Synchronize your account first',
        });
      }

      return await action(user.id);
    } catch (error) {
      if (error?.code === '23505') {
        return res.status(409).json({
          success: false,
          message: 'Dose schedule conflicts with an existing record',
        });
      }

      if (
        ['23502', '23503', '23514', '22001', '22003', '22P02']
          .includes(error?.code)
      ) {
        return res.status(422).json({
          success: false,
          message: 'Dose schedule violates a database constraint',
        });
      }

      return res.status(503).json({
        success: false,
        message: 'Dose scheduling service unavailable',
      });
    }
  }

  async function create(req, res) {
    const parsed = createDoseScheduleSchema.safeParse(req.body);

    if (!parsed.success) {
      return invalid(res, 'Invalid dose schedule data', parsed);
    }

    return withOwner(req, res, async (userId) => {
      const medicine = await medicines.findMedicineByIdForUser(
        parsed.data.medicine_id,
        userId
      );

      if (!medicine || medicine.is_active === false) {
        return notFound(res);
      }

      const schedule = await schedules.createDoseScheduleForUser(
        parsed.data.medicine_id,
        userId,
        parsed.data
      );

      if (!schedule) return notFound(res);

      return res.status(201).json({
        success: true,
        message: 'Dose schedule created',
        data: schedule,
      });
    });
  }

  async function list(req, res) {
    const parsed = listDoseSchedulesQuerySchema.safeParse(
      req.query
    );

    if (!parsed.success) {
      return invalid(
        res,
        'Invalid dose schedule query',
        parsed,
        400
      );
    }

    return withOwner(req, res, async (userId) => {
      const medicine = await medicines.findMedicineByIdForUser(
        parsed.data.medicine_id,
        userId
      );

      if (!medicine) return notFound(res);

      const records =
        await schedules.listDoseSchedulesForMedicine(
          parsed.data.medicine_id,
          userId
        );

      return res.status(200).json({
        success: true,
        data: records,
      });
    });
  }

  async function getById(req, res) {
    const parsed = doseScheduleIdSchema.safeParse(
      req.params.id
    );

    if (!parsed.success) {
      return invalid(
        res,
        'Invalid dose schedule ID',
        parsed,
        400
      );
    }

    return withOwner(req, res, async (userId) => {
      const schedule =
        await schedules.findDoseScheduleByIdForUser(
          parsed.data,
          userId
        );

      if (!schedule) return notFound(res);

      return res.status(200).json({
        success: true,
        data: schedule,
      });
    });
  }


  async function update(req, res) {
    const id = doseScheduleIdSchema.safeParse(
      req.params.id
    );

    if (!id.success) {
      return invalid(
        res,
        'Invalid dose schedule ID',
        id,
        400
      );
    }

    const parsed = updateDoseScheduleSchema.safeParse(
      req.body
    );

    if (!parsed.success) {
      return invalid(
        res,
        'Invalid dose schedule update',
        parsed
      );
    }

    return withOwner(req, res, async (userId) => {
      const updated =
        await schedules.updateDoseScheduleForUser(
          id.data,
          userId,
          parsed.data
        );

      if (!updated) return notFound(res);

      return res.status(200).json({
        success: true,
        message: 'Dose schedule updated',
        data: updated,
      });
    });
  }

  async function deactivate(req, res) {
    const id = doseScheduleIdSchema.safeParse(
      req.params.id
    );

    if (!id.success) {
      return invalid(
        res,
        'Invalid dose schedule ID',
        id,
        400
      );
    }

    return withOwner(req, res, async (userId) => {
      const deactivated =
        await schedules.deactivateDoseScheduleForUser(
          id.data,
          userId
        );

      if (!deactivated) return notFound(res);

      return res.status(200).json({
        success: true,
        message: 'Dose schedule deactivated',
        data: deactivated,
      });
    });
  }

  return { create, list, getById, update, deactivate };
}

module.exports = {
  createDoseScheduleController,
};
