'use strict';

const {
  findUserByFirebaseUid,
} = require('../repositories/user.repository');

const {
  findPatientByIdForUser,
} = require('../repositories/patient.repository');

const {
  createPrescriptionForUser,
} = require('../repositories/prescription.repository');

const {
  internalPrescriptionMetadataSchema,
  toPublicPrescription,
} = require('../validators/prescription.validator');

class PrescriptionUploadError extends Error {
  constructor(code, statusCode) {
    super(code);
    this.name = 'PrescriptionUploadError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function createPrescriptionUploadService({
  findUser = findUserByFirebaseUid,
  findPatient = findPatientByIdForUser,
  createPrescription = createPrescriptionForUser,
  storage,
} = {}) {
  if (
    !storage ||
    typeof storage.save !== 'function' ||
    typeof storage.remove !== 'function'
  ) {
    throw new TypeError(
      'A private prescription storage adapter is required'
    );
  }

  async function upload({ firebaseUid, upload: file }) {
    if (
      typeof firebaseUid !== 'string' ||
      !firebaseUid.trim() ||
      !file ||
      !Buffer.isBuffer(file.buffer)
    ) {
      throw new PrescriptionUploadError(
        'INVALID_UPLOAD',
        400
      );
    }

    const user = await findUser(firebaseUid);

    if (!user) {
      throw new PrescriptionUploadError(
        'ACCOUNT_NOT_SYNCHRONIZED',
        409
      );
    }

    const patient = await findPatient(
      file.patientId,
      user.id
    );

    if (!patient) {
      throw new PrescriptionUploadError(
        'PATIENT_NOT_FOUND',
        404
      );
    }

    let saved = null;
    let insertAttempted = false;
    let insertReturnedNoRow = false;

    try {
      saved = await storage.save(file.buffer, file.mimeType);

      const metadata =
        internalPrescriptionMetadataSchema.parse({
          patient_profile_id: file.patientId,
          file_key: saved.key,
          original_filename:
            file.originalFilename ?? null,
          mime_type: file.mimeType,
          file_size_bytes: saved.size,
          prescription_date:
            file.prescriptionDate ?? null,
        });

      insertAttempted = true;

      const created = await createPrescription(
        user.id,
        metadata
      );

      if (!created) {
        insertReturnedNoRow = true;

        throw new PrescriptionUploadError(
          'PATIENT_NOT_FOUND',
          404
        );
      }

      return toPublicPrescription(created);
    } catch (error) {
      // Once an INSERT was attempted, an exception may mean
      // the database committed but its response was lost.
      // Preserve the file unless the INSERT definitively
      // returned no row.
      const safeToRemove =
        !insertAttempted || insertReturnedNoRow;

      if (
        safeToRemove &&
        saved &&
        typeof saved.key === 'string'
      ) {
        try {
          await storage.remove(saved.key);
        } catch (_) {
          // Do not expose storage keys or filesystem paths.
          // Reconciliation of orphaned files is required.
          throw new PrescriptionUploadError(
            'ORPHAN_CLEANUP_FAILED',
            503
          );
        }
      }

      if (error instanceof PrescriptionUploadError) {
        throw error;
      }

      throw new PrescriptionUploadError(
        'PRESCRIPTION_UPLOAD_FAILED',
        503
      );
    }
  }

  return Object.freeze({ upload });
}

module.exports = {
  createPrescriptionUploadService,
  PrescriptionUploadError,
};
