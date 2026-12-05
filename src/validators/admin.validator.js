'use strict';

const { z } = require('zod');

const uuid = z.uuid();
const pagination = z.strictObject({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
});
const accountSearch = z.strictObject({
  query: z.string().trim().min(2).max(50).regex(/^[a-zA-Z0-9_]+$/),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
});
const accountStatus = z.strictObject({
  status: z.enum(['ACTIVE', 'SUSPENDED']),
  note: z.string().trim().min(1).max(500),
});
const resolveReport = z.strictObject({
  decision: z.enum(['HIDE', 'DISMISS']),
  note: z.string().trim().max(500).optional(),
});
const visibility = z.strictObject({
  status: z.enum(['VISIBLE', 'HIDDEN']),
  note: z.string().trim().max(500).optional(),
});

module.exports = {
  uuid,
  pagination,
  accountSearch,
  accountStatus,
  resolveReport,
  visibility,
};
