'use strict';

const {
  MAX_FILE_BYTES,
} = require('../storage/local-prescription-storage');

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47,
  0x0d, 0x0a, 0x1a, 0x0a,
]);

const SUPPORTED_MIME_TYPES = Object.freeze([
  'application/pdf',
  'image/jpeg',
  'image/png',
]);

function detectPrescriptionFileType(buffer) {
  if (!Buffer.isBuffer(buffer)) {
    return null;
  }

  // PDF header.
  if (
    buffer.length >= 5 &&
    buffer.subarray(0, 5).toString('ascii') === '%PDF-'
  ) {
    return 'application/pdf';
  }

  // JPEG start-of-image and end-of-image markers.
  if (
    buffer.length >= 4 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff &&
    buffer[buffer.length - 2] === 0xff &&
    buffer[buffer.length - 1] === 0xd9
  ) {
    return 'image/jpeg';
  }

  // PNG signature followed by the first IHDR chunk.
  if (
    buffer.length >= 33 &&
    buffer.subarray(0, 8).equals(PNG_SIGNATURE) &&
    buffer.readUInt32BE(8) === 13 &&
    buffer.subarray(12, 16).toString('ascii') === 'IHDR'
  ) {
    return 'image/png';
  }

  return null;
}

function validatePrescriptionFile(
  buffer,
  { declaredMimeType } = {},
) {
  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length === 0 ||
    buffer.length > MAX_FILE_BYTES
  ) {
    throw new Error('Invalid prescription file size');
  }

  const detectedMimeType =
    detectPrescriptionFileType(buffer);

  if (
    !detectedMimeType ||
    !SUPPORTED_MIME_TYPES.includes(detectedMimeType)
  ) {
    throw new Error('Unsupported prescription file type');
  }

  if (
    declaredMimeType !== undefined &&
    (
      typeof declaredMimeType !== 'string' ||
      declaredMimeType.trim().toLowerCase() !==
        detectedMimeType
    )
  ) {
    throw new Error('Prescription MIME type mismatch');
  }

  return Object.freeze({
    mimeType: detectedMimeType,
    size: buffer.length,
  });
}

module.exports = {
  validatePrescriptionFile,
  detectPrescriptionFileType,
  SUPPORTED_MIME_TYPES,
};
