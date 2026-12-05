'use strict';

const express = require('express');

const {
  requireAuth,
} = require('../middleware/auth.middleware');

const {
  createPatientController,
} = require('../controllers/patient.controller');

function createPatientRouter({
  authMiddleware = requireAuth,
  findUser,
  repository,
} = {}) {
  const router = express.Router();

  const controller = createPatientController({
    findUser,
    repository,
  });

  // Every patient operation requires verified Firebase authentication.
  router.use(authMiddleware);

  router.post('/', controller.create);
  router.get('/', controller.list);
  router.get('/:id', controller.getById);
  router.patch('/:id', controller.update);
  router.delete('/:id', controller.removeFamilyMember);

  return router;
}

module.exports = {
  patientRoutes: createPatientRouter(),
  createPatientRouter,
};
