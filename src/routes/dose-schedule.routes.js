'use strict';

const express = require('express');

const {
  requireAuth,
} = require('../middleware/auth.middleware');

const {
  createDoseScheduleController,
} = require('../controllers/dose-schedule.controller');

function createDoseScheduleRouter({
  authMiddleware = requireAuth,
  findUser,
  medicines,
  schedules,
} = {}) {
  const router = express.Router();

  const controller = createDoseScheduleController({
    findUser,
    medicines,
    schedules,
  });

  router.use(authMiddleware);

  router.post('/', controller.create);
  router.get('/', controller.list);
  router.get('/:id', controller.getById);
  router.patch('/:id', controller.update);
  router.post('/:id/deactivate', controller.deactivate);

  return router;
}

module.exports = {
  doseScheduleRoutes: createDoseScheduleRouter(),
  createDoseScheduleRouter,
};
