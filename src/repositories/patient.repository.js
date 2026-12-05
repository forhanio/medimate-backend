'use strict';

const { query } = require('../database/query');

const defaultDb = { query };

const PATIENT_COLUMNS = `
  id,
  user_id,
  display_name,
  relationship,
  date_of_birth::text AS date_of_birth,
  timezone,
  allergies,
  medical_conditions,
  created_at,
  updated_at
`;

const UPDATE_COLUMNS = Object.freeze({
  display_name: 'display_name',
  relationship: 'relationship',
  date_of_birth: 'date_of_birth',
  timezone: 'timezone',
  allergies: 'allergies',
  medical_conditions: 'medical_conditions',
});

async function createPatient(userId, data, db = defaultDb) {
  const result = await db.query(
    `
      INSERT INTO public.patient_profiles (
        user_id,
        display_name,
        relationship,
        date_of_birth,
        timezone,
        allergies,
        medical_conditions
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING ${PATIENT_COLUMNS}
    `,
    [
      userId,
      data.display_name,
      data.relationship,
      data.date_of_birth ?? null,
      data.timezone ?? 'Asia/Dhaka',
      data.allergies ?? null,
      data.medical_conditions ?? null,
    ]
  );

  return result.rows[0];
}

async function listPatientsByUserId(
  userId,
  db = defaultDb
) {
  const result = await db.query(
    `
      SELECT ${PATIENT_COLUMNS}
      FROM public.patient_profiles
      WHERE user_id = $1
      ORDER BY created_at ASC, id ASC
    `,
    [userId]
  );

  return result.rows;
}

async function findPatientByIdForUser(
  patientId,
  userId,
  db = defaultDb
) {
  const result = await db.query(
    `
      SELECT ${PATIENT_COLUMNS}
      FROM public.patient_profiles
      WHERE id = $1
        AND user_id = $2
      LIMIT 1
    `,
    [patientId, userId]
  );

  return result.rows[0] ?? null;
}

async function updatePatientForUser(
  patientId,
  userId,
  changes,
  db = defaultDb
) {
  const entries = Object.entries(changes);

  if (entries.length === 0) {
    throw new TypeError('Update requires at least one field');
  }

  const assignments = [];
  const values = [patientId, userId];

  for (const [field, value] of entries) {
    const column = UPDATE_COLUMNS[field];

    if (!column || value === undefined) {
      throw new TypeError('Invalid patient update field');
    }

    values.push(value);
    assignments.push(
      `${column} = $${values.length}`
    );
  }

  const result = await db.query(
    `
      UPDATE public.patient_profiles
      SET
        ${assignments.join(', ')},
        updated_at = NOW()
      WHERE id = $1
        AND user_id = $2
      RETURNING ${PATIENT_COLUMNS}
    `,
    values
  );

  return result.rows[0] ?? null;
}

async function deleteFamilyPatientForUser(
  patientId,
  userId,
  db = defaultDb
) {
  const result = await db.query(
    `
      DELETE FROM public.patient_profiles
      WHERE id = $1
        AND user_id = $2
        AND relationship <> 'SELF'
      RETURNING id
    `,
    [patientId, userId]
  );

  return result.rows[0] ?? null;
}

module.exports = {
  createPatient,
  listPatientsByUserId,
  findPatientByIdForUser,
  updatePatientForUser,
  deleteFamilyPatientForUser,
};
