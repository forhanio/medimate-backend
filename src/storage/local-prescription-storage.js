'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { constants } = require('node:fs');

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const KEY_PATTERN = /^[a-f0-9]{32}$/;

function validateKey(key) {
  if (typeof key !== 'string' || !KEY_PATTERN.test(key)) {
    throw new Error('Invalid storage key');
  }
}

function isInside(parent, target) {
  const relative = path.relative(parent, target);

  return relative === '' ||
    (
      relative !== '..' &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative)
    );
}

async function rejectSymlinkComponents(target) {
  const absolute = path.resolve(target);
  const components = [];

  let current = absolute;

  while (true) {
    components.push(current);

    const parent = path.dirname(current);

    if (parent === current) break;

    current = parent;
  }

  // Inspect from the filesystem root toward the storage directory.
  for (const component of components.reverse()) {
    let info;

    try {
      info = await fs.lstat(component);
    } catch (error) {
      if (error.code === 'ENOENT') {
        continue;
      }

      throw error;
    }

    if (info.isSymbolicLink()) {
      throw new Error('Symlinked prescription storage path');
    }

    if (!info.isDirectory()) {
      throw new Error('Non-directory storage path component');
    }
  }
}

function createLocalPrescriptionStorage({
  directory = process.env.PRESCRIPTION_STORAGE_DIR,
  projectDirectory = process.cwd(),
} = {}) {
  if (
    typeof directory !== 'string' ||
    !path.isAbsolute(directory)
  ) {
    throw new Error(
      'PRESCRIPTION_STORAGE_DIR must be an absolute path'
    );
  }

  const root = path.resolve(directory);
  const projectRoot = path.resolve(projectDirectory);

  if (isInside(projectRoot, root)) {
    throw new Error(
      'Prescription storage must be outside the repository'
    );
  }

  async function ensureDirectory() {
    // Inspect existing ancestors before any mkdir operation.
    await rejectSymlinkComponents(root);

    await fs.mkdir(root, {
      recursive: true,
      mode: 0o700,
    });

    await rejectSymlinkComponents(root);

    const info = await fs.lstat(root);

    if (!info.isDirectory() || info.isSymbolicLink()) {
      throw new Error('Unsafe prescription storage directory');
    }

    if ((info.mode & 0o077) !== 0) {
      throw new Error(
        'Prescription storage directory permissions are too broad'
      );
    }

    if (
      typeof process.getuid === 'function' &&
      info.uid !== process.getuid()
    ) {
      throw new Error('Unexpected storage directory owner');
    }

    const realRoot = await fs.realpath(root);

    if (
      realRoot !== root ||
      isInside(projectRoot, realRoot)
    ) {
      throw new Error('Unsafe prescription storage path');
    }
  }

  async function save(buffer) {
    if (
      !Buffer.isBuffer(buffer) ||
      buffer.length === 0 ||
      buffer.length > MAX_FILE_BYTES
    ) {
      throw new Error('Invalid prescription file size');
    }

    await ensureDirectory();

    const key = randomBytes(16).toString('hex');
    const filename = path.join(root, key);

    // O_EXCL prevents overwriting an existing entry.
    const handle = await fs.open(
      filename,
      constants.O_WRONLY |
        constants.O_CREAT |
        constants.O_EXCL |
        constants.O_NOFOLLOW,
      0o600
    );

    let closed = false;

    try {
      await handle.writeFile(buffer);
      await handle.sync();
      await handle.close();

      closed = true;

      return {
        key,
        size: buffer.length,
      };
    } catch (error) {
      if (!closed) {
        await handle.close().catch(() => {});
      }

      // Best-effort cleanup of an incomplete private file.
      await fs.unlink(filename).catch(() => {});

      throw error;
    }
  }

  async function read(key) {
    validateKey(key);
    await ensureDirectory();

    const handle = await fs.open(
      path.join(root, key),
      constants.O_RDONLY | constants.O_NOFOLLOW
    );

    try {
      const info = await handle.stat();

      if (
        !info.isFile() ||
        info.size <= 0 ||
        info.size > MAX_FILE_BYTES ||
        (info.mode & 0o077) !== 0
      ) {
        throw new Error('Unsafe stored prescription file');
      }

      if (
        typeof process.getuid === 'function' &&
        info.uid !== process.getuid()
      ) {
        throw new Error('Unexpected prescription file owner');
      }

      return await handle.readFile();
    } finally {
      await handle.close();
    }
  }

  async function remove(key) {
    validateKey(key);
    await ensureDirectory();

    const filename = path.join(root, key);
    const info = await fs.lstat(filename);

    if (
      !info.isFile() ||
      info.isSymbolicLink() ||
      (info.mode & 0o077) !== 0
    ) {
      throw new Error('Unsafe prescription file removal');
    }

    if (
      typeof process.getuid === 'function' &&
      info.uid !== process.getuid()
    ) {
      throw new Error('Unexpected prescription file owner');
    }

    await fs.unlink(filename);
  }

  return Object.freeze({
    ensureReady: ensureDirectory,
    save,
    read,
    remove,
  });
}

module.exports = {
  createLocalPrescriptionStorage,
  MAX_FILE_BYTES,
};
