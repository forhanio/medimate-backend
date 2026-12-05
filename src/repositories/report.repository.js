'use strict';
const { query } = require('../database/query');
const defaultDb = { query };

async function findOwnedPatient(patientId, userId, db = defaultDb) {
  const result = await db.query(
    'SELECT id, display_name FROM public.patient_profiles WHERE id = $1 AND user_id = $2 LIMIT 1',
    [patientId, userId]
  );
  return result.rows[0] ?? null;
}

// Each outcome is grouped by the schedule's IANA time zone, not by server UTC date.
// No missing log is inferred to be MISSED. This is NOT a true adherence rate.
async function recordedOutcomes(patientId, userId, from, to, db = defaultDb) {
  const result = await db.query(`
    SELECT
      (l.scheduled_for AT TIME ZONE s.timezone)::date::text AS day,
      l.status,
      COUNT(*)::int AS count
    FROM public.dose_logs AS l
    JOIN public.dose_schedules AS s ON s.id = l.dose_schedule_id
    JOIN public.medicines AS m ON m.id = s.medicine_id
    JOIN public.patient_profiles AS p ON p.id = m.patient_profile_id
    WHERE p.id = $1 AND p.user_id = $2
      AND (l.scheduled_for AT TIME ZONE s.timezone)::date BETWEEN $3::date AND $4::date
      AND l.status IN ('TAKEN', 'MISSED', 'SKIPPED')
    GROUP BY day, l.status
    ORDER BY day ASC, l.status ASC
  `, [patientId, userId, from, to]);
  return result.rows;
}
module.exports = { findOwnedPatient, recordedOutcomes };
