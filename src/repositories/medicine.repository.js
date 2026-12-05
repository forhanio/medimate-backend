'use strict';

const { query } = require('../database/query');

const defaultDb = { query };

const MEDICINE_COLUMNS = `
  m.id,
  m.patient_profile_id,
  m.name,
  m.strength,
  m.dosage_form,
  m.stock_quantity::text AS stock_quantity,
  m.refill_threshold::text AS refill_threshold,
  (
    m.is_active
    AND m.refill_threshold IS NOT NULL
    AND m.stock_quantity <= m.refill_threshold
  ) AS refill_needed,
  m.stock_unit,
  m.instructions,
  m.is_active,
  m.created_at,
  m.updated_at
`;

const UPDATE_COLUMNS = Object.freeze({
  name: 'name',
  strength: 'strength',
  dosage_form: 'dosage_form',
  stock_quantity: 'stock_quantity',
  refill_threshold: 'refill_threshold',
  stock_unit: 'stock_unit',
  instructions: 'instructions',
  is_active: 'is_active',
});

async function createMedicine(userId, data, db = defaultDb) {
  const result = await db.query(
    `
      INSERT INTO public.medicines AS m (
        patient_profile_id,
        name,
        strength,
        dosage_form,
        stock_quantity,
        refill_threshold,
        stock_unit,
        instructions
      )
      SELECT
        p.id,
        $3,
        $4,
        $5,
        $6,
        $7,
        $8,
        $9
      FROM public.patient_profiles AS p
      WHERE p.id = $1
        AND p.user_id = $2
      RETURNING ${MEDICINE_COLUMNS}
    `,
    [
      data.patient_profile_id,
      userId,
      data.name,
      data.strength ?? null,
      data.dosage_form ?? null,
      data.stock_quantity ?? 0,
      data.refill_threshold ?? null,
      data.stock_unit,
      data.instructions ?? null,
    ]
  );

  // Null means the patient does not exist or is not owned.
  return result.rows[0] ?? null;
}

async function listMedicinesForPatient(
  patientId,
  userId,
  db = defaultDb
) {
  const result = await db.query(
    `
      SELECT ${MEDICINE_COLUMNS}
      FROM public.medicines AS m
      JOIN public.patient_profiles AS p
        ON p.id = m.patient_profile_id
      WHERE p.id = $1
        AND p.user_id = $2
      ORDER BY m.created_at ASC, m.id ASC
    `,
    [patientId, userId]
  );

  return result.rows;
}

async function findMedicineByIdForUser(
  medicineId,
  userId,
  db = defaultDb
) {
  const result = await db.query(
    `
      SELECT ${MEDICINE_COLUMNS}
      FROM public.medicines AS m
      JOIN public.patient_profiles AS p
        ON p.id = m.patient_profile_id
      WHERE m.id = $1
        AND p.user_id = $2
      LIMIT 1
    `,
    [medicineId, userId]
  );

  return result.rows[0] ?? null;
}

async function updateMedicineForUser(
  medicineId,
  userId,
  changes,
  db = defaultDb
) {
  const entries = Object.entries(changes);

  if (entries.length === 0) {
    throw new TypeError(
      'Medicine update requires at least one field'
    );
  }

  const assignments = [];
  const values = [medicineId, userId];

  for (const [field, value] of entries) {
    const column = UPDATE_COLUMNS[field];

    if (!column || value === undefined) {
      throw new TypeError('Invalid medicine update field');
    }

    values.push(value);
    assignments.push(`${column} = $${values.length}`);
  }

  const result = await db.query(
    `
      UPDATE public.medicines AS m
      SET
        ${assignments.join(', ')},
        updated_at = NOW()
      WHERE m.id = $1
        AND EXISTS (
          SELECT 1
          FROM public.patient_profiles AS p
          WHERE p.id = m.patient_profile_id
            AND p.user_id = $2
        )
      RETURNING ${MEDICINE_COLUMNS}
    `,
    values
  );

  return result.rows[0] ?? null;
}

async function deactivateMedicineForUser(
  medicineId,
  userId,
  db = defaultDb
) {
  return updateMedicineForUser(
    medicineId,
    userId,
    { is_active: false },
    db
  );
}

module.exports = {
  createMedicine,
  listMedicinesForPatient,
  findMedicineByIdForUser,
  updateMedicineForUser,
  deactivateMedicineForUser,
};
