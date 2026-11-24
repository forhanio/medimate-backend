'use strict';

const {
  findUserByFirebaseUid,
} = require('../repositories/user.repository');

const readRepository = require(
  '../repositories/dose-log.repository'
);

const writeRepository = require(
  '../repositories/dose-log-write.repository'
);

const {
  doseLogIdSchema,
  recordDoseOutcomeSchema,
} = require('../validators/dose-log.validator');

function createDoseLogController({
  findUser = findUserByFirebaseUid,
  reads = readRepository,
  writes = writeRepository,
} = {}) {

  function errorResponse(res, status, message) {
    return res.status(status).json({
      success: false,
      message,
    });
  }

  function validationError(res, parsed, status) {
    return res.status(status).json({
      success: false,
      message: 'Invalid dose log request',
      errors: parsed.error.issues.map(issue => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }

  async function withOwner(req, res, action) {
    try {
      const uid = req.auth?.uid;

      if (typeof uid !== 'string' || !uid.trim()) {
        return errorResponse(
          res, 401, 'Authentication required'
        );
      }

      const user = await findUser(uid);

      if (!user?.id) {
        return errorResponse(
          res, 409, 'Synchronize your account first'
        );
      }

      return await action(user.id);

    } catch (error) {
      if (error?.code === '23505') {
        return errorResponse(
          res, 409, 'Dose occurrence already recorded'
        );
      }

      if (
        ['23502', '23503', '23514',
          '22001', '22003', '22P02'].includes(error?.code)
      ) {
        return errorResponse(
          res, 422, 'Dose log violates a database constraint'
        );
      }

      return errorResponse(
        res, 503, 'Dose log service unavailable'
      );
    }
  }

  function validatePath(req, res) {
    const parsed = doseLogIdSchema.safeParse(
      req.params.id
    );

    if (!parsed.success) {
      validationError(res, parsed, 400);
      return null;
    }

    return parsed.data;
  }

  function hasUnexpectedQuery(req) {
    return Object.keys(req.query ?? {}).length > 0;
  }

  async function record(req, res) {
    const scheduleId = validatePath(req, res);
    if (!scheduleId) return;

    if (hasUnexpectedQuery(req)) {
      return errorResponse(
        res, 400, 'Unexpected query parameters'
      );
    }

    const parsed = recordDoseOutcomeSchema.safeParse(
      req.body
    );

    if (!parsed.success) {
      return validationError(res, parsed, 422);
    }

    return withOwner(req, res, async userId => {
      const result =
        await writes.recordDoseOutcomeForUser(
          scheduleId,
          userId,
          parsed.data.scheduled_for,
          parsed.data.status
        );

      switch (result.kind) {
        case 'CREATED':
          return res.status(201).json({
            success: true,
            message: 'Dose outcome recorded',
            data: result.data,
          });

        case 'NOT_FOUND':
          return errorResponse(
            res, 404, 'Dose schedule not found'
          );

        case 'INVALID_OCCURRENCE':
          return errorResponse(
            res, 422, 'Invalid scheduled occurrence'
          );

        case 'DUPLICATE':
          return errorResponse(
            res, 409, 'Dose occurrence already recorded'
          );

        default:
          return errorResponse(
            res, 503, 'Dose log service unavailable'
          );
      }
    });
  }

  async function list(req, res) {
    const scheduleId = validatePath(req, res);
    if (!scheduleId) return;

    if (hasUnexpectedQuery(req)) {
      return errorResponse(
        res, 400, 'Unexpected query parameters'
      );
    }

    return withOwner(req, res, async userId => {
      const schedule =
        await reads.findOwnedDoseSchedule(
          scheduleId,
          userId
        );

      if (!schedule) {
        return errorResponse(
          res, 404, 'Dose schedule not found'
        );
      }

      const records =
        await reads.listDoseLogsForUser(
          scheduleId,
          userId
        );

      return res.status(200).json({
        success: true,
        data: records,
      });
    });
  }

  return { record, list };
}

module.exports = {
  createDoseLogController,
};
