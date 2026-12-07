'use strict';

const { z } = require('zod');

const {
  MAX_FILE_BYTES,
} = require('../storage/local-prescription-storage');

const prescriptionIdSchema = z.string().uuid();

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid prescription date')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);

    return !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value;
  }, 'Invalid calendar date');

const filenameSchema = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .refine(
    (value) => !/[/\\\x00-\x1f\x7f]/.test(value),
    'Invalid original filename'
  );

const internalPrescriptionMetadataSchema = z.object({
  patient_profile_id: prescriptionIdSchema,

  // Generated exclusively by the private storage adapter.
  file_key: z.string().regex(/^(?:supabase\/)?[a-f0-9]{32}$/),

  original_filename: filenameSchema.nullable().optional(),

  mime_type: z.enum([
    'application/pdf',
    'image/jpeg',
    'image/png',
  ]),

  file_size_bytes: z.number()
    .int()
    .min(1)
    .max(MAX_FILE_BYTES),

  prescription_date: dateSchema.nullable().optional(),
}).strict();

const listPrescriptionQuerySchema = z.object({
  patient_id: prescriptionIdSchema,
}).strict();

function toPublicPrescription(record) {
  if (!record || typeof record !== 'object') {
    throw new TypeError('Invalid prescription record');
  }

  // Deliberate allowlist: do not use {...record}.
  return {
    id: record.id,
    patient_profile_id: record.patient_profile_id,
    original_filename: record.original_filename ?? null,
    mime_type: record.mime_type,
    file_size_bytes: record.file_size_bytes,
    prescription_date: record.prescription_date ?? null,
    created_at: record.created_at,
  };
}

module.exports = {
  prescriptionIdSchema,
  internalPrescriptionMetadataSchema,
  listPrescriptionQuerySchema,
  toPublicPrescription,
};
