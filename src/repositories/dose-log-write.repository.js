'use strict';

const {
  withTransaction,
} = require('../database/transaction');

const {
  isValidDoseOccurrence,
} = require('../services/dose-occurrence.service');

const ALLOWED_STATUSES = new Set([
  'TAKEN',
  'MISSED',
  'SKIPPED',
]);

const LOCK_OWNED_SCHEDULE_SQL = `
  SELECT
    s.id,
    s.medicine_id,
    s.scheduled_time::text AS scheduled_time,
    s.timezone,
    s.frequency_type,
    s.days_of_week,
    s.start_date::text AS start_date,
    s.end_date::text AS end_date,
    s.is_active
  FROM public.dose_schedules AS s
  JOIN public.medicines AS m
    ON m.id = s.medicine_id
  JOIN public.patient_profiles AS p
    ON p.id = m.patient_profile_id
  WHERE s.id = $1
    AND p.user_id = $2
    AND s.is_active = TRUE
    AND m.is_active = TRUE
  FOR UPDATE OF s
`;

const INSERT_OUTCOME_SQL = `
  INSERT INTO public.dose_logs (
    dose_schedule_id,
    scheduled_for,
    status,
    taken_at
  )
  SELECT
    $1::uuid,
    $3::timestamptz,
    $4::varchar,
    CASE
      WHEN $4 = 'TAKEN'
      THEN NOW()
      ELSE NULL
    END
  WHERE EXISTS (
    SELECT 1
    FROM public.dose_schedules AS s
    JOIN public.medicines AS m
      ON m.id = s.medicine_id
    JOIN public.patient_profiles AS p
      ON p.id = m.patient_profile_id
    WHERE s.id = $1
      AND p.user_id = $2
      AND s.is_active = TRUE
      AND m.is_active = TRUE
  )
  ON CONFLICT ON CONSTRAINT
    dose_log_occurrence_unique
  DO NOTHING
  RETURNING
    id,
    dose_schedule_id,
    scheduled_for,
    status,
    taken_at,
    created_at,
    updated_at
`;

/**
 * Record one outcome for an owned, active dose schedule.
 *
 * All SQL executes inside the same transaction.
 * The schedule row is locked before occurrence validation.
 *
 * Results:
 * CREATED
 * NOT_FOUND
 * INVALID_OCCURRENCE
 * DUPLICATE
 *
 * This operation never updates existing dose logs.
 */
async function recordDoseOutcomeForUser(
  scheduleId,
  userId,
  scheduledFor,
  status,
  {
    transaction = withTransaction,
  } = {}
) {
  if (
    typeof scheduleId !== 'string' ||
    typeof userId !== 'string' ||
    typeof scheduledFor !== 'string' ||
    !ALLOWED_STATUSES.has(status)
  ) {
    throw new TypeError('Invalid dose outcome arguments');
  }

  return transaction(async (db) => {
    const owned = await db.query(
      LOCK_OWNED_SCHEDULE_SQL,
      [scheduleId, userId]
    );

    const schedule = owned.rows[0];

    if (!schedule) {
      return {
        kind: 'NOT_FOUND',
      };
    }

    if (!isValidDoseOccurrence(schedule, scheduledFor)) {
      return {
        kind: 'INVALID_OCCURRENCE',
      };
    }

    const result = await db.query(
      INSERT_OUTCOME_SQL,
      [
        scheduleId,
        userId,
        scheduledFor,
        status,
      ]
    );

    if (!result.rows[0]) {
      return {
        kind: 'DUPLICATE',
      };
    }

    return {
      kind: 'CREATED',
      data: result.rows[0],
    };
  });
}

module.exports = {
  recordDoseOutcomeForUser,
};
