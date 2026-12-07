'use strict';
const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const { createReportController } = require('../controllers/report.controller');
function createReportRouter({ authMiddleware = requireAuth, findUser, repository } = {}) {
  const router = express.Router();
  const controller = createReportController({ findUser, repository });
  router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.get('/outcomes', authMiddleware, controller.outcomes);
  router.get('/crystal-adherence', authMiddleware, controller.crystalAdherence);
  return router;
}
module.exports = { reportRoutes: createReportRouter(), createReportRouter };
