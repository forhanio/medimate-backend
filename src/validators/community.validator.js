'use strict';
const { z } = require('zod');
const uuid = z.uuid();
const pagination = z.strictObject({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
});
const post = z.strictObject({
  title: z.string().trim().min(1).max(200),
  content: z.string().trim().min(1).max(5000),
});
const comment = z.strictObject({ content: z.string().trim().min(1).max(2000) });
const reaction = z.strictObject({ reaction_type: z.enum(['LIKE', 'DISLIKE']) });
const report = z.strictObject({
  content_type: z.enum(['POST', 'COMMENT']),
  content_id: uuid,
  reason: z.string().trim().min(1).max(500),
});
module.exports = { uuid, pagination, post, comment, reaction, report };
