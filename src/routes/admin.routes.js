'use strict';

const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const {
  createRequireAdmin,
  parseAdminFirebaseUids,
} = require('../middleware/admin.middleware');
const { createAdminController } = require('../controllers/admin.controller');

function createAdminRouter({
  authMiddleware = requireAuth,
  adminFirebaseUids = parseAdminFirebaseUids(),
  adminMiddleware,
  repository,
} = {}) {
  const router = express.Router();
  const controller = createAdminController({ repository, adminFirebaseUids });
  router.use(
    authMiddleware,
    adminMiddleware ?? createRequireAdmin({ adminFirebaseUids })
  );
  router.get('/overview', controller.overview);
  router.get('/reports', controller.listReports);
  router.get('/users', controller.searchAccounts);
  router.put('/users/:id/status', controller.setAccountStatus);
  router.post('/reports/:id/resolve', controller.resolveReport);
  router.get('/audit', controller.listAudit);
  router.put('/content/:type/:id/visibility', controller.setContentVisibility);
  return router;
}

module.exports = { createAdminRouter };
