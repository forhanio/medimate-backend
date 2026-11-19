'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  validatePrescriptionFile,
  detectPrescriptionFileType,
} = require('../src/validators/prescription-file.validator');

const {
  MAX_FILE_BYTES,
} = require('../src/storage/local-prescription-storage');

const pdf = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n'
);

const jpeg = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0,
  0x00, 0x02,
  0xff, 0xd9,
]);

const png = Buffer.from([
  0x89, 0x50, 0x4e, 0x47,
  0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01,
  0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00,
]);

test('detects PDF signature', () => {
  assert.equal(
    detectPrescriptionFileType(pdf),
    'application/pdf'
  );
});

test('detects JPEG signature', () => {
  assert.equal(
    detectPrescriptionFileType(jpeg),
    'image/jpeg'
  );
});

test('detects PNG signature', () => {
  assert.equal(
    detectPrescriptionFileType(png),
    'image/png'
  );
});

test('accepts matching declared MIME type', () => {
  const result = validatePrescriptionFile(pdf, {
    declaredMimeType: 'application/pdf',
  });

  assert.equal(result.mimeType, 'application/pdf');
  assert.equal(result.size, pdf.length);
});

test('rejects mismatched declared MIME type', () => {
  assert.throws(
    () => validatePrescriptionFile(pdf, {
      declaredMimeType: 'image/png',
    }),
    /MIME type mismatch/
  );
});

test('rejects unsupported arbitrary bytes', () => {
  assert.throws(
    () => validatePrescriptionFile(
      Buffer.from('not a prescription')
    ),
    /Unsupported prescription file type/
  );
});

test('rejects empty files', () => {
  assert.throws(
    () => validatePrescriptionFile(Buffer.alloc(0)),
    /Invalid prescription file size/
  );
});

test('rejects files over the size limit', () => {
  assert.throws(
    () => validatePrescriptionFile(
      Buffer.alloc(MAX_FILE_BYTES + 1)
    ),
    /Invalid prescription file size/
  );
});

test('rejects missing file content', () => {
  assert.throws(
    () => validatePrescriptionFile(null),
    /Invalid prescription file size/
  );
});
