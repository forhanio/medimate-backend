'use strict';

const { query } = require('../database/query');

const defaultDb = { query };

const SCHEDULE_COLUMNS = `
  s.id,
  s.medicine_id,
  s.dose_amount::text AS dose_amount,
  s.dose_unit,
  s.scheduled_time::text AS scheduled_time,
  s.timezone,
  s.frequency_type,
  s.days_of_week,
  s.start_date,
  s.end_date,
  s.is_active,
  s.created_at,
  s.updated_at
`;

/**
 * Create a schedule only when the medicine belongs
 * to an owned patient profile.
 *
 * Returns null when the medicine is inaccessible
 * or inactive.
 *
 * All request fields must be validated by the
 * controller before invoking this repository.
 */
async function createDoseScheduleForUser(
  medicineId,
  userId,
  data,
  db = defaultDb
) {
  const result = await db.query(
    `
      INSERT INTO public.dose_schedules AS s (
        medicine_id,
        dose_amount,
        dose_unit,
        scheduled_time,
        timezone,
        frequency_type,
        days_of_week,
        start_date,
        end_date
      )
      SELECT
        m.id,
        $3,
        $4,
        $5,
        $6,
        $7,
        $8,
        $9,
        $10
      FROM public.medicines AS m
      JOIN public.patient_profiles AS p
        ON p.id = m.patient_profile_id
      WHERE m.id = $1
        AND p.user_id = $2
        AND m.is_active = TRUE
      RETURNING ${SCHEDULE_COLUMNS}
    `,
    [
      medicineId,
      userId,
      data.dose_amount,
      data.dose_unit,
      data.scheduled_time,
      data.timezone,
      data.frequency_type,
      data.days_of_week ?? null,
      data.start_date,
      data.end_date ?? null,
    ]
  );

  return result.rows[0] ?? null;
}

/**
 * List schedules for one medicine only when
 * its patient profile belongs to the user.
 *
 * An inaccessible medicine returns an empty list.
 * The controller may separately perform an
 * ownership check to return HTTP 404.
 */
async function listDoseSchedulesForMedicine(
  medicineId,
  userId,
  db = defaultDb
) {
  const result = await db.query(
    `
      SELECT ${SCHEDULE_COLUMNS}
      FROM public.dose_schedules AS s
      JOIN public.medicines AS m
        ON m.id = s.medicine_id
      JOIN public.patient_profiles AS p
        ON p.id = m.patient_profile_id
      WHERE m.id = $1
        AND p.user_id = $2
      ORDER BY
        s.scheduled_time ASC,
        s.id ASC
    `,
    [medicineId, userId]
  );

  return result.rows;
}

/**
 * Read one schedule while checking patient
 * ownership in the same database query.
 */
async function findDoseScheduleByIdForUser(
  scheduleId,
  userId,
  db = defaultDb
) {
  const result = await db.query(
    `
      SELECT ${SCHEDULE_COLUMNS}
      FROM public.dose_schedules AS s
      JOIN public.medicines AS m
        ON m.id = s.medicine_id
      JOIN public.patient_profiles AS p
        ON p.id = m.patient_profile_id
      WHERE s.id = $1
        AND p.user_id = $2
      LIMIT 1
    `,
    [scheduleId, userId]
  );

  return result.rows[0] ?? null;
}


// Explicit column allowlist. Never interpolate user-provided
// field names into SQL.
const UPDATE_COLUMNS = Object.freeze({
  dose_amount: 'dose_amount',
  dose_unit: 'dose_unit',
  scheduled_time: 'scheduled_time',
  timezone: 'timezone',
  frequency_type: 'frequency_type',
  days_of_week: 'days_of_week',
  start_date: 'start_date',
  end_date: 'end_date',
});

/**
 * Update only an active schedule belonging to the user.
 *
 * Existing dose_logs remain unchanged. PostgreSQL CHECK
 * constraints enforce final date and frequency consistency,
 * including when only one date is updated.
 *
 * Controller must validate changes before this call.
 */
async function updateDoseScheduleForUser(
  scheduleId,
  userId,
  changes,
  db = defaultDb
) {
  if (
    !changes ||
    typeof changes !== 'object' ||
    Array.isArray(changes)
  ) {
    throw new TypeError('Invalid schedule updates');
  }

  const entries = Object.entries(changes);

  if (entries.length === 0) {
    throw new TypeError(
      'Schedule update requires at least one field'
    );
  }

  const hasFrequency = Object.prototype.hasOwnProperty.call(
    changes, 'frequency_type'
  );

  const hasWeekdays = Object.prototype.hasOwnProperty.call(
    changes, 'days_of_week'
  );

  if (hasFrequency !== hasWeekdays) {
    throw new TypeError(
      'Frequency and weekdays must change together'
    );
  }

  if (hasFrequency) {
    const validTransition =
      (
        changes.frequency_type === 'DAILY' &&
        changes.days_of_week === null
      ) ||
      (
        changes.frequency_type === 'WEEKLY' &&
        Array.isArray(changes.days_of_week) &&
        changes.days_of_week.length > 0
      );

    if (!validTransition) {
      throw new TypeError('Invalid frequency transition');
    }
  }

  const assignments = [];
  const values = [scheduleId, userId];

  for (const [field, value] of entries) {
    const column = UPDATE_COLUMNS[field];

    if (!column || value === undefined) {
      throw new TypeError('Invalid schedule update field');
    }

    values.push(value);
    assignments.push(`${column} = $${values.length}`);
  }

  const result = await db.query(
    `
      UPDATE public.dose_schedules AS s
      SET
        ${assignments.join(', ')},
        updated_at = NOW()
      WHERE s.id = $1
        AND s.is_active = TRUE
        AND EXISTS (
          SELECT 1
          FROM public.medicines AS m
          JOIN public.patient_profiles AS p
            ON p.id = m.patient_profile_id
          WHERE m.id = s.medicine_id
            AND m.is_active = TRUE
            AND p.user_id = $2
        )
      RETURNING ${SCHEDULE_COLUMNS}
    `,
    values
  );

  return result.rows[0] ?? null;
}

/**
 * Soft-deactivate an active owned schedule.
 * Never delete historical dose logs.
 */
async function deactivateDoseScheduleForUser(
  scheduleId,
  userId,
  db = defaultDb
) {
  const result = await db.query(
    `
      UPDATE public.dose_schedules AS s
      SET
        is_active = FALSE,
        updated_at = NOW()
      WHERE s.id = $1
        AND s.is_active = TRUE
        AND EXISTS (
          SELECT 1
          FROM public.medicines AS m
          JOIN public.patient_profiles AS p
            ON p.id = m.patient_profile_id
          WHERE m.id = s.medicine_id
            AND p.user_id = $2
        )
      RETURNING ${SCHEDULE_COLUMNS}
    `,
    [scheduleId, userId]
  );

  return result.rows[0] ?? null;
}

module.exports = {
  createDoseScheduleForUser,
  listDoseSchedulesForMedicine,
  findDoseScheduleByIdForUser,
  updateDoseScheduleForUser,
  deactivateDoseScheduleForUser,
};
