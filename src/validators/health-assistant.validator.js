'use strict';

const { z } = require('zod');

const questionSchema = z.strictObject({
  message: z.string().trim().min(1).max(4000),
});

module.exports = { questionSchema };
