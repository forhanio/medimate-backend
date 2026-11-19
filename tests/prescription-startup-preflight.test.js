'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const projectDirectory = path.resolve(__dirname, '..');

function runWithStorage(directory) {
  return spawnSync(
    process.execPath,
    ['src/server.js'],
    {
      cwd: projectDirectory,
      env: {
        ...process.env,
        PRESCRIPTION_STORAGE_DIR: directory,
      },
      encoding: 'utf8',
      timeout: 10000,
    }
  );
}

function assertStartupBlocked(result) {
  assert.equal(
    result.error,
    undefined,
    result.error?.message
  );

  assert.equal(result.status, 1);

  assert.match(
    result.stderr,
    /private prescription storage is not ready/
  );

  assert.doesNotMatch(
    result.stdout,
    /MediMate API running/
  );

  assert.doesNotMatch(
    result.stderr,
    /\/home\/forhan|node_modules|at Object\./
  );
}

test(
  'startup rejects storage configured inside repository',
  () => {
    const result = runWithStorage(
      path.join(projectDirectory, 'uploads')
    );

    assertStartupBlocked(result);
  }
);

test(
  'startup rejects relative storage configuration',
  () => {
    const result = runWithStorage('./uploads');

    assertStartupBlocked(result);
  }
);
