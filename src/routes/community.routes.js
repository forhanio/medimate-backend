'use strict';
const express = require('express');
const { requireAuth } = require('../middleware/auth.middleware');
const { createCommunityController } = require('../controllers/community.controller');
function createCommunityRouter({ authMiddleware = requireAuth, findUser, repository } = {}) {
  const router = express.Router();
  const controller = createCommunityController({ findUser, repository });
  router.use(authMiddleware);
  router.get('/posts', controller.listPosts);
  router.post('/posts', controller.createPost);
  router.get('/posts/:id', controller.getPost);
  router.get('/posts/:id/events', controller.streamEvents);
  router.get('/posts/:id/comments', controller.listComments);
  router.post('/posts/:id/comments', controller.createComment);
  router.post('/posts/:id/reaction', controller.setReaction);
  router.post('/reports', controller.createReport);
  return router;
}
module.exports = { communityRoutes: createCommunityRouter(), createCommunityRouter };
