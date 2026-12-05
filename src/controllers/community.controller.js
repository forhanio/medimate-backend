'use strict';
const { findUserByFirebaseUid } = require('../repositories/user.repository');
const repoDefault = require('../repositories/community.repository');
const schemas = require('../validators/community.validator');
const eventsDefault = require('../services/community-events.service');
function createCommunityController({ findUser = findUserByFirebaseUid, repository = repoDefault, events = eventsDefault } = {}) {
  function parse(schema, value, res, status) {
    const parsed = schema.safeParse(value);
    if (parsed.success) return parsed.data;
    res.status(status).json({ success: false, message: 'Invalid community request', errors: parsed.error.issues.map(i => ({ field: i.path.join('.'), message: i.message })) });
    return null;
  }
  function wrap(action) {
    return async (req, res) => {
      try {
        if (!req.auth?.uid) return res.status(401).json({ success: false, message: 'Authentication required' });
        const user = await findUser(req.auth.uid);
        if (!user) return res.status(409).json({ success: false, message: 'Synchronize your account before using Community' });
        return await action(req, res, user.id);
      } catch (error) {
        const status = error?.code === '23505' ? 409 : ['23502', '23503', '23514', '22001', '22003'].includes(error?.code) ? 422 : 503;
        return res.status(status).json({ success: false, message: status === 503 ? 'Community service unavailable' : 'Community request conflicts with database constraints' });
      }
    };
  }
  const badId = (req, res) => parse(schemas.uuid, req.params.id, res, 400);
  const badPage = (req, res) => parse(schemas.pagination, req.query, res, 400);
  const notFound = res => res.status(404).json({ success: false, message: 'Post not found' });
  return {
    streamEvents: async (req, res) => {
      if (!req.auth?.uid) {
        return res.status(401).json({ success: false, message: 'Authentication required' });
      }
      const id = badId(req, res);
      if (!id) return;
      try {
        const user = await findUser(req.auth.uid);
        if (!user) {
          return res.status(409).json({ success: false, message: 'Synchronize your account before using Community' });
        }
        const post = await repository.getPost(id);
        if (!post) return notFound(res);

        // Validate before sending streaming headers, so failures remain JSON.
        const unsubscribe = events.subscribe(id, ({ type }) => {
          if (res.writableEnded || res.destroyed) return;
          try { res.write(`event: post-changed\ndata: ${JSON.stringify({ type })}\n\n`); }
          catch (_) { cleanup(); }
        });
        let closed = false;
        let heartbeat;
        function cleanup() {
          if (closed) return;
          closed = true;
          if (heartbeat) clearInterval(heartbeat);
          unsubscribe();
        }
        res.status(200);
        res.set({
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'Connection': 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        res.flushHeaders?.();
        req.on('aborted', cleanup);
        res.on('close', cleanup);
        res.write('event: ready\ndata: {}\n\n');
        heartbeat = setInterval(() => {
          if (res.writableEnded || res.destroyed) return cleanup();
          try { res.write(': keepalive\n\n'); } catch (_) { cleanup(); }
        }, 25000);
        heartbeat.unref?.();
      } catch (error) {
        if (res.headersSent) { res.end(); return; }
        return res.status(503).json({
          success: false,
          message: 'Community event stream unavailable',
        });
      }
    },
    listPosts: wrap(async (req, res) => { const page = badPage(req,res); if (!page) return; return res.json({ success: true, data: await repository.listPosts(page) }); }),
    getPost: wrap(async (req, res) => { const id = badId(req,res); if (!id) return; const data = await repository.getPost(id); return data ? res.json({ success: true, data }) : notFound(res); }),
    createPost: wrap(async (req, res, userId) => { const data = parse(schemas.post, req.body, res, 422); if (!data) return; return res.status(201).json({ success: true, data: await repository.createPost(userId, data) }); }),
    listComments: wrap(async (req, res) => { const id = badId(req,res); if (!id) return; const page = badPage(req,res); if (!page) return; const post = await repository.getPost(id); if (!post) return notFound(res); return res.json({ success: true, data: await repository.listComments(id, page) }); }),
    createComment: wrap(async (req, res, userId) => {
      const id = badId(req, res);
      if (!id) return;
      const data = parse(schemas.comment, req.body, res, 422);
      if (!data) return;
      const item = await repository.createComment(id, userId, data);
      if (!item) return notFound(res);
      events.publish(id, 'comment');
      return res.status(201).json({ success: true, data: item });
    }),
    setReaction: wrap(async (req, res, userId) => {
      const id = badId(req, res);
      if (!id) return;
      const data = parse(schemas.reaction, req.body, res, 422);
      if (!data) return;
      const item = await repository.setReaction(id, userId, data.reaction_type);
      if (!item) return notFound(res);
      events.publish(id, 'reaction');
      return res.json({ success: true, data: item });
    }),
    createReport: wrap(async (req, res, userId) => {
      const data = parse(schemas.report, req.body, res, 422);
      if (!data) return;
      const item = await repository.createReport(userId, data);
      if (!item) return res.status(404).json({ success: false, message: 'Community content not found' });
      return res.status(201).json({ success: true, data: item });
    }),
  };
}
module.exports = { createCommunityController };
