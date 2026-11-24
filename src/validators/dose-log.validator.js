'use strict';

const { z } = require('zod');

// API accepts UTC timestamps only.
// Clients must convert local scheduled occurrences
// to UTC before submitting them.
//
// Strict millisecond precision prevents ambiguous
// local timestamps and inconsistent timestamp formats.
//
// Calendar validity is confirmed by round-tripping
// through Date rather than relying on Date.parse alone.
const utcOccurrenceSchema = z.string()
  .regex(
    /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d\.\d{3}Z$/,
    'Use ISO 8601 UTC with milliseconds'
  )
  .refine((value) => {
    const date = new Date(value);

    return (
      !Number.isNaN(date.getTime()) &&
      date.toISOString() === value
    );
  }, 'Invalid UTC occurrence timestamp');

// PENDING is reserved for internal scheduling.
// Clients may record only an adherence outcome.
const doseLogOutcomeSchema = z.enum([
  'TAKEN',
  'MISSED',
  'SKIPPED',
]);

const doseLogIdSchema = z.string().uuid();

const recordDoseOutcomeSchema = z.object({
  scheduled_for: utcOccurrenceSchema,
  status: doseLogOutcomeSchema,
}).strict();

const listDoseLogsQuerySchema = z.object({
  dose_schedule_id: doseLogIdSchema,
}).strict();

module.exports = {
  doseLogIdSchema,
  utcOccurrenceSchema,
  doseLogOutcomeSchema,
  recordDoseOutcomeSchema,
  listDoseLogsQuerySchema,
};
