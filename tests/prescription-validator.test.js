'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  internalPrescriptionMetadataSchema,
  listPrescriptionQuerySchema,
  toPublicPrescription,
} = require('../src/validators/prescription.validator');

const patientId = '123e4567-e89b-42d3-a456-426614174000';

function validMetadata(overrides = {}) {
  return {
    patient_profile_id: patientId,
    file_key: 'a'.repeat(32),
    original_filename: 'synthetic-qa.pdf',
    mime_type: 'application/pdf',
    file_size_bytes: 1024,
    prescription_date: '2026-11-15',
    ...overrides,
  };
}

test('accepts valid internal prescription metadata', () => {
  const result = internalPrescriptionMetadataSchema.parse(
    validMetadata()
  );

  assert.equal(result.file_size_bytes, 1024);
  assert.equal(result.mime_type, 'application/pdf');
});

test('rejects client-supplied ownership fields', () => {
  assert.equal(
    internalPrescriptionMetadataSchema.safeParse(
      validMetadata({ user_id: patientId })
    ).success,
    false
  );
});

test('rejects unsafe original filenames', () => {
  for (const filename of [
    '../private.pdf',
    'folder\\private.pdf',
    'unsafe\nname.pdf',
  ]) {
    assert.equal(
      internalPrescriptionMetadataSchema.safeParse(
        validMetadata({
          original_filename: filename,
        })
      ).success,
      false
    );
  }
});

test('rejects invalid calendar dates', () => {
  assert.equal(
    internalPrescriptionMetadataSchema.safeParse(
      validMetadata({
        prescription_date: '2026-02-30',
      })
    ).success,
    false
  );
});

test('rejects oversized prescription metadata', () => {
  assert.equal(
    internalPrescriptionMetadataSchema.safeParse(
      validMetadata({
        file_size_bytes: 10 * 1024 * 1024 + 1,
      })
    ).success,
    false
  );
});

test('rejects invalid internal file keys', () => {
  assert.equal(
    internalPrescriptionMetadataSchema.safeParse(
      validMetadata({
        file_key: '../unsafe',
      })
    ).success,
    false
  );
});

test('validates patient-scoped list queries', () => {
  assert.equal(
    listPrescriptionQuerySchema.safeParse({
      patient_id: patientId,
    }).success,
    true
  );

  assert.equal(
    listPrescriptionQuerySchema.safeParse({
      patient_id: patientId,
      user_id: patientId,
    }).success,
    false
  );
});

test('public serialization never exposes storage key', () => {
  const publicRecord = toPublicPrescription({
    id: 'prescription-qa-id',
    ...validMetadata(),
    created_at: new Date('2026-11-15T00:00:00Z'),
    internal_secret: 'must-not-leak',
  });

  assert.equal(
    Object.hasOwn(publicRecord, 'file_key'),
    false
  );

  assert.equal(
    Object.hasOwn(publicRecord, 'internal_secret'),
    false
  );

  assert.equal(
    publicRecord.mime_type,
    'application/pdf'
  );

  assert.equal(
    publicRecord.original_filename,
    'synthetic-qa.pdf'
  );
});
