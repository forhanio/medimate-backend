'use strict';

const { query } = require('../database/query');
const { withTransaction } = require('../database/transaction');
const defaultDb = { query };

async function overview(db = defaultDb) {
  const result = await db.query(`
    SELECT
      (SELECT COUNT(*) FROM public.users)::bigint AS users,
      (SELECT COUNT(*) FROM public.patient_profiles)::bigint AS patients,
      (SELECT COUNT(*) FROM public.medicines)::bigint AS medicines,
      (SELECT COUNT(*) FROM public.prescriptions)::bigint AS prescriptions,
      (SELECT COUNT(*) FROM public.dose_schedules)::bigint AS dose_schedules,
      (SELECT COUNT(*) FROM public.dose_logs)::bigint AS dose_logs,
      (SELECT COUNT(*) FROM public.pharmacies WHERE is_active = TRUE)::bigint AS active_pharmacies,
      (SELECT COUNT(*) FROM public.posts)::bigint AS community_posts
  `);
  const row = result.rows[0];
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key, Number(value)])
  );
}

async function listOpenReports({ limit, offset }, db = defaultDb) {
  const result = await db.query(`
    SELECT
      r.id AS report_id,
      r.content_type,
      r.content_id,
      r.reason,
      r.created_at,
      CASE WHEN r.content_type = 'POST' THEN p.title ELSE NULL END AS content_title,
      CASE WHEN r.content_type = 'POST' THEN p.content ELSE c.content END AS content,
      CASE WHEN r.content_type = 'POST' THEN post_author.username ELSE comment_author.username END AS author_username
    FROM public.community_reports r
    LEFT JOIN public.posts p ON r.content_type = 'POST' AND p.id = r.content_id
    LEFT JOIN public.users post_author ON post_author.id = p.user_id
    LEFT JOIN public.comments c ON r.content_type = 'COMMENT' AND c.id = r.content_id
    LEFT JOIN public.users comment_author ON comment_author.id = c.user_id
    WHERE r.status = 'OPEN'
    ORDER BY r.created_at ASC, r.id ASC
    LIMIT $1 OFFSET $2
  `, [limit, offset]);
  return result.rows;
}

async function listAudit({ limit, offset }, db = defaultDb) {
  const result = await db.query(`
    SELECT id, admin_firebase_uid, action, target_type, target_id,
      report_id, reason, created_at
    FROM public.admin_audit_log
    ORDER BY created_at DESC, id DESC
    LIMIT $1 OFFSET $2
  `, [limit, offset]);
  return result.rows;
}

async function searchAccounts({ query: search, limit, offset }, db = defaultDb) {
  const result = await db.query(`
    SELECT id, username, account_status, created_at
    FROM public.users
    WHERE POSITION(LOWER($1) IN LOWER(username)) > 0
    ORDER BY username ASC, id ASC
    LIMIT $2 OFFSET $3
  `, [search, limit, offset]);
  return result.rows;
}

async function setAccountStatus({
  userId,
  adminFirebaseUid,
  protectedFirebaseUids,
  status,
  note = null,
}, transaction = withTransaction) {
  return transaction(async (db) => {
    const userResult = await db.query(`
      SELECT id, username, firebase_uid, account_status
      FROM public.users
      WHERE id = $1
      FOR UPDATE
    `, [userId]);
    const user = userResult.rows[0];
    if (!user) return null;

    if (
      status === 'SUSPENDED' &&
      protectedFirebaseUids.includes(user.firebase_uid)
    ) {
      const error = new Error('Administrator accounts cannot be suspended');
      error.code = 'PROTECTED_ADMIN_TARGET';
      throw error;
    }

    if (user.account_status === status) {
      return {
        id: user.id,
        username: user.username,
        account_status: status,
        changed: false,
      };
    }

    await db.query(`
      UPDATE public.users
      SET account_status = $2, updated_at = NOW()
      WHERE id = $1
    `, [user.id, status]);
    await db.query(`
      INSERT INTO public.admin_audit_log
        (admin_firebase_uid, action, target_type, target_id, reason)
      VALUES ($1, $2, 'USER', $3, $4)
    `, [
      adminFirebaseUid,
      status === 'SUSPENDED' ? 'SUSPEND_USER' : 'RESTORE_USER',
      user.id,
      note,
    ]);

    return {
      id: user.id,
      username: user.username,
      account_status: status,
      changed: true,
    };
  });
}

async function resolveReport({
  reportId,
  adminFirebaseUid,
  decision,
  note = null,
}, transaction = withTransaction) {
  return transaction(async (db) => {
    const reportResult = await db.query(`
      SELECT id, content_type, content_id, status
      FROM public.community_reports
      WHERE id = $1
      FOR UPDATE
    `, [reportId]);
    const report = reportResult.rows[0];
    if (!report) return null;
    if (report.status !== 'OPEN') {
      const error = new Error('Community report has already been resolved');
      error.code = 'REPORT_ALREADY_RESOLVED';
      throw error;
    }

    let postId = null;
    let action;
    let targetType;
    let targetId;
    let status;
    if (decision === 'HIDE') {
      const table = report.content_type === 'POST' ? 'posts' : 'comments';
      const contentResult = await db.query(
        `UPDATE public.${table} SET moderation_status = 'HIDDEN' WHERE id = $1 RETURNING id${table === 'comments' ? ', post_id' : ''}`,
        [report.content_id]
      );
      const content = contentResult.rows[0];
      if (!content) {
        const error = new Error('Reported community content no longer exists');
        error.code = 'CONTENT_NOT_FOUND';
        throw error;
      }
      postId = table === 'posts' ? content.id : content.post_id;
      action = `HIDE_${report.content_type}`;
      targetType = report.content_type;
      targetId = report.content_id;
      status = 'ACTIONED';
    } else {
      action = 'DISMISS_REPORT';
      targetType = 'REPORT';
      targetId = report.id;
      status = 'DISMISSED';
    }

    await db.query(`
      UPDATE public.community_reports
      SET status = $2,
          resolution_note = $3,
          resolved_by_firebase_uid = $4,
          resolved_at = NOW(),
          updated_at = NOW()
      WHERE id = $1
    `, [report.id, status, note, adminFirebaseUid]);
    await db.query(`
      INSERT INTO public.admin_audit_log
        (admin_firebase_uid, action, target_type, target_id, report_id, reason)
      VALUES ($1, $2, $3, $4, $5, $6)
    `, [adminFirebaseUid, action, targetType, targetId, report.id, note]);

    return {
      reportId: report.id,
      contentType: report.content_type,
      contentId: report.content_id,
      postId,
      status,
    };
  });
}

async function setContentVisibility({
  contentType,
  contentId,
  adminFirebaseUid,
  status,
  note = null,
}, transaction = withTransaction) {
  return transaction(async (db) => {
    const table = contentType === 'POST' ? 'posts' : 'comments';
    const desired = status;
    const updateResult = await db.query(
      `UPDATE public.${table} SET moderation_status = $2 WHERE id = $1 AND moderation_status <> $2 RETURNING id${table === 'comments' ? ', post_id' : ''}`,
      [contentId, desired]
    );
    let content = updateResult.rows[0];
    let changed = true;
    if (!content) {
      const existing = await db.query(
        `SELECT id, moderation_status${table === 'comments' ? ', post_id' : ''} FROM public.${table} WHERE id = $1`,
        [contentId]
      );
      content = existing.rows[0];
      if (!content) return null;
      changed = false;
    }

    const postId = table === 'posts' ? content.id : content.post_id;
    if (changed) {
      await db.query(`
        INSERT INTO public.admin_audit_log
          (admin_firebase_uid, action, target_type, target_id, reason)
        VALUES ($1, $2, $3, $4, $5)
      `, [
        adminFirebaseUid,
        `${status === 'HIDDEN' ? 'HIDE' : 'RESTORE'}_${contentType}`,
        contentType,
        contentId,
        note,
      ]);
    }
    return { contentType, contentId, postId, status: desired, changed };
  });
}

module.exports = {
  overview,
  searchAccounts,
  setAccountStatus,
  listOpenReports,
  listAudit,
  resolveReport,
  setContentVisibility,
};
