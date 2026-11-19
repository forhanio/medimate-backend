'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

const {
  createPrescriptionUploadLimiter,
} = require('../src/middleware/prescription-upload-limit.middleware');

function makeResponse() {
  const res = new EventEmitter();

  res.statusCode = 200;
  res.headers = {};
  res.body = null;

  res.setHeader = (key, value) => {
    res.headers[key] = value;
  };

  res.status = (code) => {
    res.statusCode = code;
    return res;
  };

  res.json = (value) => {
    res.body = value;
    res.emit('finish');
    return res;
  };

  return res;
}

function enter(limiter) {
  const res = makeResponse();
  let nextCalled = false;

  limiter({}, res, () => {
    nextCalled = true;
  });

  return { res, nextCalled };
}

test('allows requests within concurrency limit', () => {
  const limiter = createPrescriptionUploadLimiter({
    maxConcurrent: 2,
  });

  const first = enter(limiter);
  const second = enter(limiter);

  assert.equal(first.nextCalled, true);
  assert.equal(second.nextCalled, true);

  first.res.emit('finish');
  second.res.emit('finish');
});

test('rejects excess concurrent requests with HTTP 429', () => {
  const limiter = createPrescriptionUploadLimiter({
    maxConcurrent: 1,
  });

  const first = enter(limiter);
  const second = enter(limiter);

  assert.equal(first.nextCalled, true);
  assert.equal(second.nextCalled, false);
  assert.equal(second.res.statusCode, 429);
  assert.equal(second.res.headers['Retry-After'], '1');

  first.res.emit('finish');
});

test('releases slot when response finishes', () => {
  const limiter = createPrescriptionUploadLimiter({
    maxConcurrent: 1,
  });

  const first = enter(limiter);
  first.res.emit('finish');

  const second = enter(limiter);

  assert.equal(second.nextCalled, true);
  second.res.emit('finish');
});

test('releases slot when response closes', () => {
  const limiter = createPrescriptionUploadLimiter({
    maxConcurrent: 1,
  });

  const first = enter(limiter);
  first.res.emit('close');

  const second = enter(limiter);

  assert.equal(second.nextCalled, true);
  second.res.emit('finish');
});

test('does not release a slot twice', () => {
  const limiter = createPrescriptionUploadLimiter({
    maxConcurrent: 1,
  });

  const first = enter(limiter);

  first.res.emit('finish');
  first.res.emit('close');

  const second = enter(limiter);
  const third = enter(limiter);

  assert.equal(second.nextCalled, true);
  assert.equal(third.nextCalled, false);
  assert.equal(third.res.statusCode, 429);

  second.res.emit('finish');
});

test('rejects invalid concurrency configuration', () => {
  for (const value of [0, -1, 1.5, NaN, '2']) {
    assert.throws(
      () => createPrescriptionUploadLimiter({
        maxConcurrent: value,
      }),
      /positive integer/
    );
  }
});
