'use strict';

const express = require('express');

const {
  requireAuth,
} = require('../middleware/auth.middleware');

const {
  getMe,
  createSyncMe,
} = require('../controllers/auth.controller');

const {
  availability,
  updateUsername,
} = require('../controllers/username.controller');

const createAuthRouter = ({
  authMiddleware = requireAuth,
  syncUser,
} = {}) => {
  const router = express.Router();

  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/me', authMiddleware, getMe);

  router.post(
    '/sync',
    authMiddleware,
    createSyncMe({ syncUser }),
  );

  router.get('/username-availability', availability);
  router.patch('/username', authMiddleware, updateUsername);

  return router;
};

module.exports = {
  authRoutes: createAuthRouter(),
  createAuthRouter,
};
