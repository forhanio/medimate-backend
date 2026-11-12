const express = require('express');

const { requireAuth } = require('../middleware/auth.middleware');
const { getMe } = require('../controllers/auth.controller');

const createAuthRouter = ({
  authMiddleware = requireAuth,
} = {}) => {
  const router = express.Router();

  router.get('/me', authMiddleware, getMe);

  return router;
};

module.exports = {
  authRoutes: createAuthRouter(),
  createAuthRouter,
};
