'use strict';

const { query } = require('../database/query');

const defaultDb = { query };

const PRESCRIPTION_COLUMNS = `
  pr.id,
  pr.patient_profile_id,
  pr.file_key,
  pr.original_filename,
  pr.mime_type,
  pr.file_size_bytes::text AS file_size_bytes,
  pr.prescription_date::text AS prescription_date,
  pr.created_at
`;

async function createPrescriptionForUser(
  userId,
  data,
  db = defaultDb
) {
  const result = await db.query(
    `
      INSERT INTO public.prescriptions AS pr (
        patient_profile_id,
        file_key,
        original_filename,
        mime_type,
        file_size_bytes,
        prescription_date
      )
      SELECT
        p.id,
        $3,
        $4,
        $5,
        $6,
        $7
      FROM public.patient_profiles AS p
      WHERE p.id = $1
        AND p.user_id = $2
      RETURNING ${PRESCRIPTION_COLUMNS}
    `,
    [
      data.patient_profile_id,
      userId,
      data.file_key,
      data.original_filename ?? null,
      data.mime_type,
      data.file_size_bytes,
      data.prescription_date ?? null,
    ]
  );

  // Null means the patient does not exist or is not owned.
  return result.rows[0] ?? null;
}

async function listPrescriptionsForPatient(
  patientId,
  userId,
  db = defaultDb
) {
  const result = await db.query(
    `
      SELECT ${PRESCRIPTION_COLUMNS}
      FROM public.prescriptions AS pr
      JOIN public.patient_profiles AS p
        ON p.id = pr.patient_profile_id
      WHERE p.id = $1
        AND p.user_id = $2
      ORDER BY pr.created_at DESC, pr.id DESC
    `,
    [patientId, userId]
  );

  return result.rows;
}

async function findPrescriptionByIdForUser(
  prescriptionId,
  userId,
  db = defaultDb
) {
  const result = await db.query(
    `
      SELECT ${PRESCRIPTION_COLUMNS}
      FROM public.prescriptions AS pr
      JOIN public.patient_profiles AS p
        ON p.id = pr.patient_profile_id
      WHERE pr.id = $1
        AND p.user_id = $2
      LIMIT 1
    `,
    [prescriptionId, userId]
  );

  return result.rows[0] ?? null;
}

async function deletePrescriptionForUser(prescriptionId, userId, db = defaultDb) {
  const result = await db.query(
    `
      WITH removed AS (
        DELETE FROM public.prescriptions AS pr
        USING public.patient_profiles AS p
        WHERE pr.id = $1 AND pr.patient_profile_id = p.id AND p.user_id = $2
        RETURNING pr.file_key
      ), queued AS (
        INSERT INTO medimate_private.prescription_file_deletions (file_key)
        SELECT file_key FROM removed
        ON CONFLICT (file_key) DO UPDATE SET next_attempt_at = NOW()
      )
      SELECT EXISTS (SELECT 1 FROM removed) AS deleted
    `,
    [prescriptionId, userId]
  );
  return result.rows[0].deleted;
}

module.exports = {
  createPrescriptionForUser,
  listPrescriptionsForPatient,
  findPrescriptionByIdForUser,
  deletePrescriptionForUser,
};
