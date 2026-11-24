'use strict';

const { query } = require('../database/query');

const defaultDb = { query };

/**
 * PostgreSQL DATE must be returned as YYYY-MM-DD text.
 * The occurrence service deliberately rejects Date objects.
 */
const OWNED_SCHEDULE_COLUMNS = `
  s.id,
  s.medicine_id,
  s.scheduled_time::text AS scheduled_time,
  s.timezone,
  s.frequency_type,
  s.days_of_week,
  s.start_date::text AS start_date,
  s.end_date::text AS end_date,
  s.is_active
`;

const DOSE_LOG_COLUMNS = `
  l.id,
  l.dose_schedule_id,
  l.scheduled_for,
  l.status,
  l.taken_at,
  l.created_at,
  l.updated_at
`;

/**
 * Retrieve a schedule only if it belongs to the
 * authenticated PostgreSQL user.
 *
 * is_active is returned rather than filtered,
 * allowing callers to distinguish historical
 * retrieval from new outcome eligibility.
 *
 * No client-provided SQL fragments are interpolated.
 */
async function findOwnedDoseSchedule(
  scheduleId,
  userId,
  db = defaultDb
) {
  const result = await db.query(
    `
      SELECT ${OWNED_SCHEDULE_COLUMNS}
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

/**
 * List recorded dose outcomes for an owned schedule.
 *
 * Historical records remain readable after schedule
 * deactivation. An unowned or nonexistent schedule
 * returns an empty array.
 *
 * Order is deterministic for client rendering.
 */
async function listDoseLogsForUser(
  scheduleId,
  userId,
  db = defaultDb
) {
  const result = await db.query(
    `
      SELECT ${DOSE_LOG_COLUMNS}
      FROM public.dose_logs AS l
      JOIN public.dose_schedules AS s
        ON s.id = l.dose_schedule_id
      JOIN public.medicines AS m
        ON m.id = s.medicine_id
      JOIN public.patient_profiles AS p
        ON p.id = m.patient_profile_id
      WHERE l.dose_schedule_id = $1
        AND p.user_id = $2
      ORDER BY
        l.scheduled_for DESC,
        l.id DESC
    `,
    [scheduleId, userId]
  );

  return result.rows;
}

module.exports = {
  findOwnedDoseSchedule,
  listDoseLogsForUser,
};
