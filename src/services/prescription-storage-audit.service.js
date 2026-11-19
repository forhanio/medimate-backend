'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const { query } = require('../database/query');

const STORAGE_KEY_PATTERN = /^[a-f0-9]{32}$/;
const MAX_AUDIT_ENTRIES = 100000;

async function auditPrescriptionStorage({
  directory = process.env.PRESCRIPTION_STORAGE_DIR,
  db = { query },
  fsApi = fs,
} = {}) {
  if (
    typeof directory !== 'string' ||
    !path.isAbsolute(directory)
  ) {
    throw new Error('Invalid audit storage configuration');
  }

  const root = path.resolve(directory);

  // Read-only: do not create or modify any directory.
  const info = await fsApi.lstat(root);

  if (
    !info.isDirectory() ||
    info.isSymbolicLink() ||
    (info.mode & 0o077) !== 0
  ) {
    throw new Error('Unsafe audit storage directory');
  }

  // Reject paths that resolve through symlinked parents.
  const realRoot = await fsApi.realpath(root);

  if (realRoot !== root) {
    throw new Error('Unsafe audit storage path');
  }

  if (
    typeof process.getuid === 'function' &&
    info.uid !== process.getuid()
  ) {
    throw new Error('Unexpected storage directory owner');
  }

  // Never retrieve patient information, original filenames,
  // Firebase UIDs or prescription file contents.
  const result = await db.query(
    'SELECT file_key FROM public.prescriptions'
  );

  if (
    !result ||
    !Array.isArray(result.rows) ||
    result.rows.length > MAX_AUDIT_ENTRIES
  ) {
    throw new Error('Audit database result exceeds limit');
  }

  const references = new Map();
  let invalidDatabaseKeys = 0;

  for (const row of result.rows) {
    const key = row.file_key;

    if (
      typeof key !== 'string' ||
      !STORAGE_KEY_PATTERN.test(key)
    ) {
      invalidDatabaseKeys += 1;
      continue;
    }

    references.set(
      key,
      (references.get(key) ?? 0) + 1
    );
  }

  const entries = await fsApi.readdir(root, {
    withFileTypes: true,
  });

  if (entries.length > MAX_AUDIT_ENTRIES) {
    throw new Error('Audit directory exceeds limit');
  }

  const regularFileKeys = new Set();
  let unexpectedEntries = 0;

  for (const entry of entries) {
    if (
      !STORAGE_KEY_PATTERN.test(entry.name) ||
      !entry.isFile()
    ) {
      // Includes symlinks, directories, and unknown names.
      unexpectedEntries += 1;
      continue;
    }

    regularFileKeys.add(entry.name);
  }

  let matched = 0;
  let missingFiles = 0;
  let orphanCandidates = 0;
  let duplicateReferences = 0;

  for (const [key, count] of references) {
    if (count > 1) {
      duplicateReferences += count - 1;
    }

    if (regularFileKeys.has(key)) {
      matched += 1;
    } else {
      missingFiles += 1;
    }
  }

  for (const key of regularFileKeys) {
    if (!references.has(key)) {
      orphanCandidates += 1;
    }
  }

  return Object.freeze({
    totalDatabaseRows: result.rows.length,
    uniqueValidReferences: references.size,
    matched,
    missingFiles,
    orphanCandidates,
    duplicateReferences,
    invalidDatabaseKeys,
    unexpectedEntries,
    totalStorageEntries: entries.length,
  });
}

module.exports = {
  auditPrescriptionStorage,
};
