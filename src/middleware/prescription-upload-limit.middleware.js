'use strict';

function createPrescriptionUploadLimiter({
  maxConcurrent = 2,
} = {}) {
  if (
    !Number.isSafeInteger(maxConcurrent) ||
    maxConcurrent < 1
  ) {
    throw new TypeError(
      'maxConcurrent must be a positive integer'
    );
  }

  let active = 0;

  function limitPrescriptionUploads(req, res, next) {
    if (active >= maxConcurrent) {
      res.setHeader('Retry-After', '1');

      return res.status(429).json({
        success: false,
        message: 'Too many concurrent prescription uploads',
      });
    }

    active += 1;

    let released = false;

    function release() {
      if (released) return;
      released = true;

      active -= 1;

      res.off('finish', release);
      res.off('close', release);
    }

    // Covers successful completion, errors and aborted responses.
    res.once('finish', release);
    res.once('close', release);

    try {
      return next();
    } catch (error) {
      release();
      throw error;
    }
  }

  return limitPrescriptionUploads;
}

module.exports = {
  createPrescriptionUploadLimiter,
};
