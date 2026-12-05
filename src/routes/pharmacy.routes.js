'use strict';

const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const { createPharmacyController } = require('../controllers/pharmacy.controller');

function createPharmacyRouter({
  authMiddleware = requireAuth,
  repository,
  findUser,
} = {}) {
  const router = express.Router();
  const controller = createPharmacyController({ repository, findUser });
  router.get('/', controller.list);
  router.get('/:id', controller.getById);
  router.get('/:id/reviews', controller.listReviews);
  router.post('/:id/reviews', authMiddleware, controller.addReview);
  return router;
}

module.exports = {
  pharmacyRoutes: createPharmacyRouter(),
  createPharmacyRouter,
};
