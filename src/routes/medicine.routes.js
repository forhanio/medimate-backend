'use strict';

const express = require('express');

const {
  requireAuth,
} = require('../middleware/auth.middleware');

const {
  createMedicineController,
} = require('../controllers/medicine.controller');

function createMedicineRouter({
  authMiddleware = requireAuth,
  findUser,
  findPatient,
  repository,
} = {}) {
  const router = express.Router();

  const controller = createMedicineController({
    findUser,
    findPatient,
    repository,
  });

  router.use(authMiddleware);

  router.post('/', controller.create);
  router.get('/', controller.list);
  router.get('/:id', controller.getById);
  router.patch('/:id/deactivate', controller.deactivate);
  router.patch('/:id', controller.update);

  return router;
}

module.exports = {
  medicineRoutes: createMedicineRouter(),
  createMedicineRouter,
};
