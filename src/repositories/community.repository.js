'use strict';
const { query } = require('../database/query');
const defaultDb = { query };
const fields = `p.id, p.title, p.content, p.created_at, p.updated_at,
  u.username AS author_username,
  (SELECT COUNT(*)::int FROM public.comments c WHERE c.post_id = p.id AND c.moderation_status = 'VISIBLE') AS comment_count,
  (SELECT COUNT(*)::int FROM public.post_reactions r WHERE r.post_id = p.id AND r.reaction_type = 'LIKE') AS like_count,
  (SELECT COUNT(*)::int FROM public.post_reactions r WHERE r.post_id = p.id AND r.reaction_type = 'DISLIKE') AS dislike_count`;
async function listPosts({ limit, offset }, db = defaultDb) {
  const result = await db.query(`SELECT ${fields} FROM public.posts p JOIN public.users u ON u.id = p.user_id WHERE p.moderation_status = 'VISIBLE' ORDER BY p.created_at DESC, p.id DESC LIMIT $1 OFFSET $2`, [limit, offset]);
  return result.rows;
}
async function getPost(id, db = defaultDb) {
  const result = await db.query(`SELECT ${fields} FROM public.posts p JOIN public.users u ON u.id = p.user_id WHERE p.id = $1 AND p.moderation_status = 'VISIBLE' LIMIT 1`, [id]);
  return result.rows[0] ?? null;
}
async function createPost(userId, data, db = defaultDb) {
  const result = await db.query(`INSERT INTO public.posts (user_id, title, content) VALUES ($1, $2, $3) RETURNING id, title, content, created_at, updated_at`, [userId, data.title, data.content]);
  return result.rows[0];
}
async function listComments(postId, { limit, offset }, db = defaultDb) {
  const result = await db.query(`SELECT c.id, c.post_id, c.content, c.created_at, c.updated_at, u.username AS author_username FROM public.comments c JOIN public.users u ON u.id = c.user_id JOIN public.posts p ON p.id = c.post_id WHERE c.post_id = $1 AND c.moderation_status = 'VISIBLE' AND p.moderation_status = 'VISIBLE' ORDER BY c.created_at ASC, c.id ASC LIMIT $2 OFFSET $3`, [postId, limit, offset]);
  return result.rows;
}
async function createComment(postId, userId, data, db = defaultDb) {
  const result = await db.query(`INSERT INTO public.comments (post_id, user_id, content) SELECT p.id, $2, $3 FROM public.posts p WHERE p.id = $1 AND p.moderation_status = 'VISIBLE' RETURNING id, post_id, content, created_at, updated_at`, [postId, userId, data.content]);
  return result.rows[0] ?? null;
}
async function setReaction(postId, userId, type, db = defaultDb) {
  const result = await db.query(`INSERT INTO public.post_reactions AS r (post_id, user_id, reaction_type)
    SELECT p.id, $2, $3 FROM public.posts p WHERE p.id = $1 AND p.moderation_status = 'VISIBLE'
    ON CONFLICT (post_id, user_id) DO UPDATE SET reaction_type = EXCLUDED.reaction_type
    RETURNING r.id, r.post_id, r.reaction_type, r.created_at`, [postId, userId, type]);
  return result.rows[0] ?? null;
}
async function createReport(userId, { content_type: type, content_id: id, reason }, db = defaultDb) {
  const result = await db.query(`
    INSERT INTO public.community_reports
      (reporter_user_id, content_type, content_id, reason)
    SELECT $1, $2, $3, $4
    WHERE ($2::varchar = 'POST' AND EXISTS (
      SELECT 1 FROM public.posts WHERE id = $3 AND moderation_status = 'VISIBLE'
    )) OR ($2::varchar = 'COMMENT' AND EXISTS (
      SELECT 1 FROM public.comments c
      JOIN public.posts p ON p.id = c.post_id
      WHERE c.id = $3 AND c.moderation_status = 'VISIBLE'
        AND p.moderation_status = 'VISIBLE'
    ))
    RETURNING id, content_type, content_id, status, created_at
  `, [userId, type, id, reason]);
  return result.rows[0] ?? null;
}
module.exports = {
  listPosts,
  getPost,
  createPost,
  listComments,
  createComment,
  setReaction,
  createReport,
};
