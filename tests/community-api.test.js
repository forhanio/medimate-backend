'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const schemas = require('../src/validators/community.validator');
const { createCommunityRouter } = require('../src/routes/community.routes');
const { createCommunityController } = require('../src/controllers/community.controller');
const postId = '11111111-1111-4111-8111-111111111111';
function mockRepo(overrides = {}) {
  return {
    listPosts: async () => [], getPost: async () => ({ id: postId }),
    createPost: async (userId, data) => ({ id: postId, ...data, serverOwner: userId }),
    listComments: async () => [], createComment: async (id, userId, data) => ({ id: postId, post_id: id, ...data, serverOwner: userId }),
    setReaction: async (id, userId, type) => ({ post_id: id, reaction_type: type, serverOwner: userId }),
    createReport: async (userId, data) => ({ ...data, serverOwner: userId }),
    ...overrides,
  };
}
async function request(method, path, body, { repository = mockRepo(), authenticated = true, findUser = async () => ({ id: 'db-owner' }) } = {}) {
  const app = express(); app.use(express.json());
  const authMiddleware = (req, res, next) => { if (!authenticated) return res.status(401).json({ success: false }); req.auth = { uid: 'verified-firebase-uid' }; next(); };
  app.use('/api/community', createCommunityRouter({ authMiddleware, findUser, repository }));
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise(resolve => server.once('listening', resolve));
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, data: await response.json() };
  } finally { await new Promise(resolve => server.close(resolve)); }
}
test('validates post text and rejects user_id spoofing', () => {
  assert.equal(schemas.post.safeParse({ title: 'Hello', content: 'World' }).success, true);
  assert.equal(schemas.post.safeParse({ title: ' ', content: 'World' }).success, false);
  assert.equal(schemas.post.safeParse({ title: 'Hello', content: 'World', user_id: 'other' }).success, false);
  assert.equal(schemas.reaction.safeParse({ reaction_type: 'OTHER' }).success, false);
});
test('all community routes require authentication', async () => {
  assert.equal((await request('GET', '/api/community/posts', undefined, { authenticated: false })).status, 401);
  assert.equal((await request('POST', '/api/community/posts', { title:'a', content:'b' }, { authenticated: false })).status, 401);
});
test('list returns empty feed', async () => {
  const result = await request('GET', '/api/community/posts');
  assert.equal(result.status, 200); assert.deepEqual(result.data.data, []);
});
test('rejects unknown query and invalid UUID', async () => {
  assert.equal((await request('GET', '/api/community/posts?user_id=other')).status, 400);
  assert.equal((await request('GET', '/api/community/posts/not-a-uuid')).status, 400);
});
test('creates post using server-owned user id', async () => {
  const result = await request('POST', '/api/community/posts', { title:'Hello', content:'World' });
  assert.equal(result.status, 201); assert.equal(result.data.data.serverOwner, 'db-owner');
});
test('rejects spoofed author fields', async () => {
  const result = await request('POST', '/api/community/posts', { title:'Hello', content:'World', user_id: 'other' });
  assert.equal(result.status, 422);
});
test('unsynced user cannot post', async () => {
  assert.equal((await request('POST', '/api/community/posts', {title:'Hello',content:'World'}, { findUser:async()=>null })).status, 409);
});
test('comment and reaction use owner identity', async () => {
  const comment = await request('POST', `/api/community/posts/${postId}/comments`, { content: 'Thanks' });
  assert.equal(comment.status, 201); assert.equal(comment.data.data.serverOwner, 'db-owner');
  const reaction = await request('POST', `/api/community/posts/${postId}/reaction`, { reaction_type: 'LIKE' });
  assert.equal(reaction.status, 200); assert.equal(reaction.data.data.serverOwner, 'db-owner');
});
test('reports community content using the authenticated database user', async () => {
  const result = await request('POST', '/api/community/reports', {
    content_type: 'POST',
    content_id: postId,
    reason: 'Contains unsafe medical advice',
  });
  assert.equal(result.status, 201);
  assert.equal(result.data.data.serverOwner, 'db-owner');
  assert.equal(
    (await request('POST', '/api/community/reports', {
      content_type: 'COMMENT',
      content_id: 'not-a-uuid',
      reason: '',
    })).status,
    422
  );
});
test('invalid reaction rejected and missing post concealed', async () => {
  assert.equal((await request('POST', `/api/community/posts/${postId}/reaction`, { reaction_type:'LOVE' })).status, 422);
  assert.equal((await request('GET', `/api/community/posts/${postId}`, undefined, { repository: mockRepo({ getPost:async()=>null }) })).status, 404);
});
test('database errors produce sanitized response', async () => {
  const result = await request('GET', '/api/community/posts', undefined, { repository: mockRepo({ listPosts:async()=>{ throw new Error('private SQL password'); } }) });
  assert.equal(result.status,503); assert.equal(JSON.stringify(result.data).includes('password'), false);
});
test('controller supports dependency injection', () => {
  assert.equal(typeof createCommunityController({ repository:mockRepo() }).listPosts, 'function');
});
