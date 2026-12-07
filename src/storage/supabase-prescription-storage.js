'use strict';

const { randomBytes } = require('node:crypto');
const { MAX_FILE_BYTES } = require('./local-prescription-storage');
const { readBoundedResponse } = require('../services/read-bounded-response');
const { validatePrescriptionFile } = require('../validators/prescription-file.validator');

const CLOUD_KEY_PATTERN = /^supabase\/([a-f0-9]{32})$/;

function getObjectName(key) {
  const match = typeof key === 'string' && CLOUD_KEY_PATTERN.exec(key);
  if (!match) throw new Error('Invalid cloud storage key');
  return match[1];
}

function createSupabasePrescriptionStorage({
  projectUrl,
  bucket,
  secretKey,
  fetchImpl = globalThis.fetch,
}) {
  // Restrict credentials to the project's first-party Supabase Storage API.
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(projectUrl ?? '') ||
      !/^[a-z0-9][a-z0-9_-]{0,62}$/.test(bucket ?? '') ||
      !/^sb_secret_[A-Za-z0-9_-]+$/.test(secretKey ?? '')) {
    throw new Error('Invalid Supabase prescription storage configuration');
  }

  const api = `${projectUrl.replace(/\/$/, '')}/storage/v1`;

  async function request(path, { method = 'GET', headers, body } = {}) {
    return fetchImpl(`${api}/${path}`, {
      method,
      headers: { apikey: secretKey, ...headers },
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
  }

  async function ensureReady() {
    const response = await request(`bucket/${bucket}`);
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Supabase prescription bucket unavailable');
    }

    const metadata = JSON.parse(await readBoundedResponse(response, 16 * 1024));
    if (metadata?.id !== bucket || metadata.public !== false) {
      throw new Error('Supabase prescription bucket must be private');
    }
  }

  async function save(buffer, mimeType) {
    const validated = validatePrescriptionFile(buffer, { declaredMimeType: mimeType });
    await ensureReady();

    const objectName = randomBytes(16).toString('hex');
    const response = await request(`object/${bucket}/${objectName}`, {
      method: 'POST',
      headers: {
        'Content-Type': validated.mimeType,
        'Cache-Control': 'max-age=0',
        'x-upsert': 'false',
      },
      body: buffer,
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error('Supabase prescription upload failed');

    return { key: `supabase/${objectName}`, size: buffer.length };
  }

  async function read(key) {
    const response = await request(`object/authenticated/${bucket}/${getObjectName(key)}`);
    if (!response.ok) {
      await response.body?.cancel();
      const error = new Error('Supabase prescription download failed');
      if (response.status === 404) error.code = 'ENOENT';
      throw error;
    }

    return readBoundedResponse(response, MAX_FILE_BYTES);
  }

  async function remove(key) {
    const response = await request(`object/${bucket}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: [getObjectName(key)] }),
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error('Supabase prescription deletion failed');
  }

  return Object.freeze({ ensureReady, save, read, remove });
}

module.exports = { CLOUD_KEY_PATTERN, createSupabasePrescriptionStorage };
