'use strict';

const { z } = require('zod');

const doseScheduleIdSchema = z.string().uuid();

const dateSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);

    return (
      !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  }, 'Invalid calendar date');

const scheduledTimeSchema = z.string()
  .regex(
    /^([01]\d|2[0-3]):[0-5]\d$/,
    'Time must use HH:mm format'
  );

const timezoneSchema = z.string()
  .min(1)
  .max(64)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat('en-US', {
        timeZone: value,
      });

      return true;
    } catch {
      return false;
    }
  }, 'Invalid IANA timezone');

const doseAmountSchema = z.number()
  .finite()
  .positive()
  .max(999999999.999)
  .refine(
    (value) => (
      Math.abs(
        value * 1000 - Math.round(value * 1000)
      ) < 0.000001
    ),
    'Dose amount supports at most three decimal places'
  );

const weekdaysSchema = z.array(
  z.number().int().min(1).max(7)
)
  .min(1)
  .max(7)
  .refine(
    (days) => new Set(days).size === days.length,
    'Duplicate weekdays are not allowed'
  );

const createDoseScheduleSchema = z.object({
  medicine_id: doseScheduleIdSchema,

  dose_amount: doseAmountSchema,

  dose_unit: z.string().trim().min(1).max(30),

  scheduled_time: scheduledTimeSchema,

  timezone: timezoneSchema,

  frequency_type: z.enum(['DAILY', 'WEEKLY']),

  days_of_week: weekdaysSchema.nullable().optional(),

  start_date: dateSchema,

  end_date: dateSchema.nullable().optional(),
})
.strict()
.superRefine((data, context) => {
  if (data.frequency_type === 'DAILY') {
    if (data.days_of_week != null) {
      context.addIssue({
        code: 'custom',
        path: ['days_of_week'],
        message: 'Daily schedules cannot specify weekdays',
      });
    }
  }

  if (data.frequency_type === 'WEEKLY') {
    if (!Array.isArray(data.days_of_week)) {
      context.addIssue({
        code: 'custom',
        path: ['days_of_week'],
        message: 'Weekly schedules require weekdays',
      });
    }
  }

  if (
    data.end_date != null &&
    data.end_date < data.start_date
  ) {
    context.addIssue({
      code: 'custom',
      path: ['end_date'],
      message: 'End date cannot precede start date',
    });
  }
});

const updateDoseScheduleSchema = z.object({
  dose_amount: doseAmountSchema.optional(),
  dose_unit: z.string().trim().min(1).max(30).optional(),
  scheduled_time: scheduledTimeSchema.optional(),
  timezone: timezoneSchema.optional(),
  frequency_type: z.enum(['DAILY', 'WEEKLY']).optional(),
  days_of_week: weekdaysSchema.nullable().optional(),
  start_date: dateSchema.optional(),
  end_date: dateSchema.nullable().optional(),
})
.strict()
.superRefine((data, context) => {
  const fields = Object.keys(data);

  if (fields.length === 0) {
    context.addIssue({
      code: 'custom',
      message: 'At least one update field is required',
    });
  }

  // A frequency transition must be atomic:
  // DAILY -> days_of_week: null
  // WEEKLY -> nonempty days_of_week
  // Prevent partial updates from breaking database invariants.
  const hasFrequency = Object.prototype.hasOwnProperty.call(
    data, 'frequency_type'
  );

  const hasWeekdays = Object.prototype.hasOwnProperty.call(
    data, 'days_of_week'
  );

  if (hasFrequency !== hasWeekdays) {
    context.addIssue({
      code: 'custom',
      path: ['frequency_type'],
      message: 'Frequency and weekdays must be updated together',
    });
  }

  if (hasFrequency && hasWeekdays) {
    if (
      data.frequency_type === 'DAILY' &&
      data.days_of_week !== null
    ) {
      context.addIssue({
        code: 'custom',
        path: ['days_of_week'],
        message: 'Daily schedules require null weekdays',
      });
    }

    if (
      data.frequency_type === 'WEEKLY' &&
      !Array.isArray(data.days_of_week)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['days_of_week'],
        message: 'Weekly schedules require weekdays',
      });
    }
  }

  if (
    data.start_date !== undefined &&
    data.end_date != null &&
    data.end_date < data.start_date
  ) {
    context.addIssue({
      code: 'custom',
      path: ['end_date'],
      message: 'End date cannot precede start date',
    });
  }
});

const listDoseSchedulesQuerySchema = z.object({
  medicine_id: doseScheduleIdSchema,
})
.strict();

module.exports = {
  doseScheduleIdSchema,
  createDoseScheduleSchema,
  updateDoseScheduleSchema,
  listDoseSchedulesQuerySchema,
};
