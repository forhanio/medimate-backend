'use strict';

const express = require('express');

const {
  requireAuth,
} = require('../middleware/auth.middleware');

const {
  getMe,
  createSyncMe,
} = require('../controllers/auth.controller');

const createAuthRouter = ({
  authMiddleware = requireAuth,
  syncUser,
} = {}) => {
  const router = express.Router();

  router.get('/me', authMiddleware, getMe);

  router.post(
    '/sync',
    authMiddleware,
    createSyncMe({ syncUser }),
  );

  return router;
};

module.exports = {
  authRoutes: createAuthRouter(),
  createAuthRouter,
};
