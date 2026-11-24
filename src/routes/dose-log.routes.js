'use strict';

const express = require('express');

const {
  requireAuth,
} = require('../middleware/auth.middleware');

const {
  createDoseLogController,
} = require('../controllers/dose-log.controller');

function createDoseLogRouter({
  authMiddleware = requireAuth,
  findUser,
  reads,
  writes,
} = {}) {
  const router = express.Router();

  const controller = createDoseLogController({
    findUser,
    reads,
    writes,
  });

  const noStore = (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  };

  router.post(
    '/:id/dose-logs',
    noStore,
    authMiddleware,
    controller.record
  );

  router.get(
    '/:id/dose-logs',
    noStore,
    authMiddleware,
    controller.list
  );

  return router;
}

module.exports = {
  createDoseLogRouter,
  doseLogRoutes: createDoseLogRouter(),
};
