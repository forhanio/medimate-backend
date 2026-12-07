'use strict';

const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const {
  createHealthAssistantController,
} = require('../controllers/health-assistant.controller');
const { consumeHealthAssistantRequest } = require('../repositories/health-assistant-rate-limit.repository');

function rateLimitResponse(res, retryAfter) {
  if (retryAfter) res.set('Retry-After', String(retryAfter));
  return res.status(429).json({
    success: false,
    message: 'AI health assistant request limit reached',
  });
}

function createUserRateLimiter({ maxRequests = 8, windowMs = 60000, consume } = {}) {
  const requestsByUser = new Map();

  return async function rateLimitByUser(req, res, next) {
    const userId = req.auth?.uid;
    if (typeof userId !== 'string' || !userId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication token is required',
      });
    }

    if (consume) {
      let allowed;
      try {
        allowed = await consume(userId, maxRequests, windowMs);
      } catch {
        console.error('MediMate health assistant shared rate limiter unavailable');
        return res.status(503).json({
          success: false,
          message: 'AI health assistant is temporarily unavailable',
        });
      }
      return allowed ? next() : rateLimitResponse(res, Math.ceil(windowMs / 1000));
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
        return rateLimitResponse(res);
      }
      requestsByUser.set(userId, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (current.count >= maxRequests) {
      return rateLimitResponse(res, Math.max(1, Math.ceil((current.resetAt - now) / 1000)));
    }

    current.count += 1;
    return next();
  };
}

function createHealthAssistantRouter({
  authMiddleware = requireAuth,
  service,
  rateLimiter = createUserRateLimiter({
    consume: ['staging', 'production'].includes(process.env.NODE_ENV)
      ? consumeHealthAssistantRequest
      : undefined,
  }),
} = {}) {
  const router = express.Router();
  router.post(
    '/',
    (req, res, next) => {
      res.set('Cache-Control', 'no-store');
      next();
    },
    authMiddleware,
    (req, res, next) => {
      if (req.get('X-MediMate-AI-Consent') === '1') return next();
      return res.status(403).json({
        success: false,
        code: 'AI_CONSENT_REQUIRED',
        message: 'Consent is required before sending a question to the AI provider',
      });
    },
    rateLimiter,
    createHealthAssistantController({ service })
  );
  return router;
}

module.exports = { createHealthAssistantRouter, createUserRateLimiter };
