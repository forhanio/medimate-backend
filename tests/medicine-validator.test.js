'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createMedicineSchema,
  updateMedicineSchema,
  medicineIdSchema,
  stockQuantitySchema,
  refillThresholdSchema,
  listMedicinesQuerySchema,
} = require('../src/validators/medicine.validator');

const patientId = '123e4567-e89b-42d3-a456-426614174000';

const validMedicine = {
  patient_profile_id: patientId,
  name: 'Example Medicine',
  strength: '500 mg',
  dosage_form: 'Tablet',
  stock_quantity: 20.5,
  stock_unit: 'tablets',
  instructions: 'Synthetic test instructions',
};

test('Medicine validation', async (t) => {
  await t.test('accepts valid medicine input', () => {
    const result = createMedicineSchema.safeParse(validMedicine);

    assert.equal(result.success, true);
    assert.equal(result.data.name, 'Example Medicine');
  });

  await t.test('defaults stock quantity to zero', () => {
    const { stock_quantity, ...withoutStock } = validMedicine;
    const result = createMedicineSchema.safeParse(withoutStock);

    assert.equal(result.success, true);
    assert.equal(result.data.stock_quantity, 0);
  });

  await t.test('rejects blank medicine names', () => {
    const result = createMedicineSchema.safeParse({
      ...validMedicine,
      name: '   ',
    });

    assert.equal(result.success, false);
  });

  await t.test('rejects negative stock', () => {
    assert.equal(
      stockQuantitySchema.safeParse(-1).success,
      false
    );
  });

  await t.test('rejects excessive stock precision', () => {
    assert.equal(
      stockQuantitySchema.safeParse(1.1234).success,
      false
    );
  });

  await t.test('rejects stock exceeding NUMERIC(12,3)', () => {
    assert.equal(
      stockQuantitySchema.safeParse(1000000000).success,
      false
    );
  });

  await t.test('accepts a null or nonnegative refill threshold', () => {
    assert.equal(refillThresholdSchema.safeParse(null).success, true);
    assert.equal(refillThresholdSchema.safeParse(0).success, true);
    assert.equal(refillThresholdSchema.safeParse(5.125).success, true);
  });

  await t.test('rejects invalid refill thresholds', () => {
    assert.equal(refillThresholdSchema.safeParse(-1).success, false);
    assert.equal(refillThresholdSchema.safeParse(1.1234).success, false);
    assert.equal(refillThresholdSchema.safeParse(1000000000).success, false);
  });

  await t.test('rejects client supplied user_id', () => {
    const result = createMedicineSchema.safeParse({
      ...validMedicine,
      user_id: patientId,
    });

    assert.equal(result.success, false);
  });

  await t.test('rejects changing patient ownership', () => {
    const result = updateMedicineSchema.safeParse({
      patient_profile_id: patientId,
    });

    assert.equal(result.success, false);
  });

  await t.test('rejects empty updates', () => {
    assert.equal(
      updateMedicineSchema.safeParse({}).success,
      false
    );
  });

  await t.test('accepts stock updates and deactivation', () => {
    const result = updateMedicineSchema.safeParse({
      stock_quantity: 10.125,
      is_active: false,
    });

    assert.equal(result.success, true);
  });

  await t.test('allows clearing optional fields', () => {
    const result = updateMedicineSchema.safeParse({
      strength: null,
      instructions: null,
    });

    assert.equal(result.success, true);
  });

  await t.test('requires UUID for medicine IDs', () => {
    assert.equal(medicineIdSchema.safeParse('abc').success, false);
    assert.equal(medicineIdSchema.safeParse(patientId).success, true);
  });

  await t.test('validates patient list query', () => {
    assert.equal(
      listMedicinesQuerySchema.safeParse({
        patient_id: patientId,
      }).success,
      true
    );

    assert.equal(
      listMedicinesQuerySchema.safeParse({}).success,
      false
    );
  });
});
