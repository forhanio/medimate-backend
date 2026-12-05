'use strict';

const { z } = require('zod');

const medicineIdSchema = z.uuid();

const optionalText = (max) =>
  z.string().trim().max(max).nullable();

const stockQuantitySchema = z
  .number()
  .finite()
  .nonnegative()
  .max(999999999.999)
  .refine(
    (value) =>
      Math.abs(value * 1000 - Math.round(value * 1000)) <
      0.000001,
    'Stock quantity must have at most 3 decimal places'
  );

const refillThresholdSchema = stockQuantitySchema.nullable();

const medicineFields = {
  name: z.string().trim().min(1).max(200),
  strength: optionalText(100),
  dosage_form: optionalText(50),
  stock_quantity: stockQuantitySchema,
  refill_threshold: refillThresholdSchema,
  stock_unit: z.string().trim().min(1).max(30),
  instructions: optionalText(5000),
  is_active: z.boolean(),
};

const createMedicineSchema = z.strictObject({
  patient_profile_id: medicineIdSchema,
  name: medicineFields.name,
  strength: medicineFields.strength.optional(),
  dosage_form: medicineFields.dosage_form.optional(),
  stock_quantity: medicineFields.stock_quantity.default(0),
  refill_threshold: medicineFields.refill_threshold.optional(),
  stock_unit: medicineFields.stock_unit,
  instructions: medicineFields.instructions.optional(),
});

const updateMedicineSchema = z
  .strictObject({
    name: medicineFields.name.optional(),
    strength: medicineFields.strength.optional(),
    dosage_form: medicineFields.dosage_form.optional(),
    stock_quantity: medicineFields.stock_quantity.optional(),
    refill_threshold: medicineFields.refill_threshold.optional(),
    stock_unit: medicineFields.stock_unit.optional(),
    instructions: medicineFields.instructions.optional(),
    is_active: medicineFields.is_active.optional(),
  })
  .refine(
    (data) => Object.keys(data).length > 0,
    'At least one medicine field must be provided'
  );

const listMedicinesQuerySchema = z.strictObject({
  patient_id: medicineIdSchema,
});

module.exports = {
  medicineIdSchema,
  stockQuantitySchema,
  refillThresholdSchema,
  createMedicineSchema,
  updateMedicineSchema,
  listMedicinesQuerySchema,
};
