'use strict';

const { z } = require('zod');

const pharmacyIdSchema = z.string().uuid();
const listPharmaciesQuerySchema = z.object({
  city: z.string().trim().min(1).max(100).optional(),
  search: z.string().trim().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
}).strict();
const listReviewsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
}).strict();
const createReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  review_text: z.string().trim().max(2000).nullable().optional(),
}).strict();

module.exports = {
  pharmacyIdSchema,
  listPharmaciesQuerySchema,
  listReviewsQuerySchema,
  createReviewSchema,
};
