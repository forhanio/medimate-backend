'use strict';

const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const {
  createHealthAssistantController,
} = require('../controllers/health-assistant.controller');

function createUserRateLimiter({ maxRequests = 8, windowMs = 60000 } = {}) {
  const requestsByUser = new Map();

  return function rateLimitByUser(req, res, next) {
    const userId = req.auth?.uid;
    if (typeof userId !== 'string' || !userId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication token is required',
      });
    }

    const now = Date.now();
    const current = requestsByUser.get(userId);
    if (!current || current.resetAt <= now) {
      if (requestsByUser.size >= 10000) {
        for (const [id, entry] of requestsByUser) {
          if (entry.resetAt <= now) requestsByUser.delete(id);
        }
      }
      if (requestsByUser.size >= 10000) {
        return res.status(429).json({
          success: false,
          message: 'AI health assistant request limit reached',
        });
      }
      requestsByUser.set(userId, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (current.count >= maxRequests) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((current.resetAt - now) / 1000))));
      return res.status(429).json({
        success: false,
        message: 'AI health assistant request limit reached',
      });
    }

    current.count += 1;
    return next();
  };
}

function createHealthAssistantRouter({
  authMiddleware = requireAuth,
  service,
  rateLimiter = createUserRateLimiter(),
} = {}) {
  const router = express.Router();
  router.post(
    '/',
    (req, res, next) => {
      res.set('Cache-Control', 'no-store');
      next();
    },
    authMiddleware,
    rateLimiter,
    createHealthAssistantController({ service })
  );
  return router;
}

module.exports = { createHealthAssistantRouter, createUserRateLimiter };
