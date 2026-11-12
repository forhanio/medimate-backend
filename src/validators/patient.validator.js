'use strict';

const { z } = require('zod');

const patientRelationships = [
  'SELF',
  'MOTHER',
  'FATHER',
  'SPOUSE',
  'CHILD',
  'OTHER',
];

const relationshipSchema = z.enum(patientRelationships);

const dateOfBirthSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);

    return (
      !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value &&
      value <= new Date().toISOString().slice(0, 10)
    );
  }, 'Invalid or future date of birth');

const timezoneSchema = z
  .string()
  .trim()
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
  }, 'Invalid timezone');

const patientFields = {
  display_name: z.string().trim().min(1).max(100),
  relationship: relationshipSchema,
  date_of_birth: dateOfBirthSchema.nullable(),
  timezone: timezoneSchema,
  allergies: z.string().trim().max(5000).nullable(),
  medical_conditions: z.string().trim().max(5000).nullable(),
};

const createPatientSchema = z.strictObject({
  display_name: patientFields.display_name,
  relationship: patientFields.relationship,
  date_of_birth: patientFields.date_of_birth.optional(),
  timezone: patientFields.timezone.default('Asia/Dhaka'),
  allergies: patientFields.allergies.optional(),
  medical_conditions: patientFields.medical_conditions.optional(),
});

const updatePatientSchema = z
  .strictObject({
    display_name: patientFields.display_name.optional(),
    relationship: patientFields.relationship.optional(),
    date_of_birth: patientFields.date_of_birth.optional(),
    timezone: patientFields.timezone.optional(),
    allergies: patientFields.allergies.optional(),
    medical_conditions: patientFields.medical_conditions.optional(),
  })
  .refine(
    (value) => Object.keys(value).length > 0,
    'At least one field must be provided'
  );

const patientIdSchema = z.uuid();

module.exports = {
  patientRelationships,
  relationshipSchema,
  dateOfBirthSchema,
  timezoneSchema,
  createPatientSchema,
  updatePatientSchema,
  patientIdSchema,
};
