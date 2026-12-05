'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { pool } = require('../src/config/database');
const { withTransaction } = require('../src/database/transaction');
const {
  createUser,
  findAccountStatusByFirebaseUid,
} = require('../src/repositories/user.repository');
const community = require('../src/repositories/community.repository');
const admin = require('../src/repositories/admin.repository');
const {
  assertCurrentDatabase,
  getDisposableIntegrationDatabaseName,
} = require('./helpers/integration-database');

function testUser() {
  const suffix = randomUUID().replace(/-/g, '').slice(0, 20);
  return {
    username: `mod_${suffix}`,
    email: `mod_${suffix}@example.invalid`,
    firebaseUid: randomUUID(),
  };
}

test('Community moderation and audit PostgreSQL integration', async (t) => {
  const database = getDisposableIntegrationDatabaseName();
  t.after(async () => pool.end());

  await withTransaction(async (client) => {
    await assertCurrentDatabase(client, database);
    const reporter = await createUser(testUser(), client);
    const author = await createUser(testUser(), client);
    const postResult = await client.query(
      `INSERT INTO public.posts (user_id, title, content)
       VALUES ($1, 'Reported post', 'Post body') RETURNING id`,
      [author.id]
    );
    const postId = postResult.rows[0].id;
    const commentResult = await client.query(
      `INSERT INTO public.comments (post_id, user_id, content)
       VALUES ($1, $2, 'Comment body') RETURNING id`,
      [postId, author.id]
    );
    const commentId = commentResult.rows[0].id;
    const report = await community.createReport(reporter.id, {
      content_type: 'POST',
      content_id: postId,
      reason: 'Unsafe medical advice',
    }, client);
    const commentReport = await community.createReport(reporter.id, {
      content_type: 'COMMENT',
      content_id: commentId,
      reason: 'Inappropriate comment',
    }, client);

    assert.ok(report?.id);
    assert.ok(commentReport?.id);
    assert.equal((await community.getPost(postId, client)).id, postId);
    const queue = await admin.listOpenReports({ limit: 20, offset: 0 }, client);
    assert.equal(queue.length, 2);
    const queuedPost = queue.find((item) => item.report_id === report.id);
    assert.equal(queuedPost.content, 'Post body');

    const result = await admin.resolveReport({
      reportId: report.id,
      adminFirebaseUid: 'moderator-test-uid',
      decision: 'HIDE',
      note: 'Removed under community policy',
    }, async (callback) => callback(client));
    assert.equal(result.status, 'ACTIONED');
    assert.equal(result.postId, postId);
    assert.equal(await community.getPost(postId, client), null);

    const audit = await admin.listAudit({ limit: 20, offset: 0 }, client);
    assert.equal(audit.length, 1);
    assert.equal(audit[0].action, 'HIDE_POST');
    assert.equal(audit[0].admin_firebase_uid, 'moderator-test-uid');

    const restored = await admin.setContentVisibility({
      contentType: 'POST',
      contentId: postId,
      adminFirebaseUid: 'moderator-test-uid',
      status: 'VISIBLE',
      note: 'Restored after review',
    }, async (callback) => callback(client));
    assert.equal(restored.changed, true);
    assert.equal((await community.getPost(postId, client)).id, postId);

    const hiddenComment = await admin.resolveReport({
      reportId: commentReport.id,
      adminFirebaseUid: 'moderator-test-uid',
      decision: 'HIDE',
      note: 'Removed under comment policy',
    }, async (callback) => callback(client));
    assert.equal(hiddenComment.status, 'ACTIONED');
    assert.deepEqual(
      await community.listComments(postId, { limit: 20, offset: 0 }, client),
      []
    );

    const anotherReport = await community.createReport(reporter.id, {
      content_type: 'POST',
      content_id: postId,
      reason: 'Needs review',
    }, client);
    assert.ok(anotherReport?.id);
    const dismissed = await admin.resolveReport({
      reportId: anotherReport.id,
      adminFirebaseUid: 'moderator-test-uid',
      decision: 'DISMISS',
    }, async (callback) => callback(client));
    assert.equal(dismissed.status, 'DISMISSED');

    const unchanged = await admin.setContentVisibility({
      contentType: 'POST',
      contentId: postId,
      adminFirebaseUid: 'moderator-test-uid',
      status: 'VISIBLE',
    }, async (callback) => callback(client));
    assert.equal(unchanged.changed, false);
    assert.equal((await admin.listAudit({ limit: 20, offset: 0 }, client)).length, 4);

    await client.query('SAVEPOINT audit_log_permissions');
    await assert.rejects(
      client.query(
        'UPDATE public.admin_audit_log SET reason = NULL'
      ),
      (error) => error.code === '42501'
    );
    await client.query('ROLLBACK TO SAVEPOINT audit_log_permissions');

    const targetDetails = testUser();
    const target = await createUser(targetDetails, client);
    const protectedDetails = testUser();
    const protectedAdmin = await createUser(protectedDetails, client);
    await client.query('SAVEPOINT account_status_without_audit');
    await client.query(
      "UPDATE public.users SET account_status = 'SUSPENDED' WHERE id = $1",
      [target.id]
    );
    await assert.rejects(
      client.query(
        'SET CONSTRAINTS users_account_status_requires_audit IMMEDIATE'
      ),
      (error) => error.code === '23514'
    );
    await client.query('ROLLBACK TO SAVEPOINT account_status_without_audit');

    const accounts = await admin.searchAccounts({
      query: target.username,
      limit: 20,
      offset: 0,
    }, client);
    assert.equal(accounts.length, 1);
    assert.equal(accounts[0].account_status, 'ACTIVE');
    assert.deepEqual(
      Object.keys(accounts[0]).sort(),
      ['account_status', 'created_at', 'id', 'username'].sort()
    );

    const suspended = await admin.setAccountStatus({
      userId: target.id,
      adminFirebaseUid: 'moderator-test-uid',
      protectedFirebaseUids: ['moderator-test-uid', protectedDetails.firebaseUid],
      status: 'SUSPENDED',
      note: 'Repeated community abuse',
    }, async (callback) => callback(client));
    assert.equal(suspended.account_status, 'SUSPENDED');
    assert.equal(
      await findAccountStatusByFirebaseUid(targetDetails.firebaseUid, client),
      'SUSPENDED'
    );
    await assert.rejects(
      admin.setAccountStatus({
        userId: protectedAdmin.id,
        adminFirebaseUid: 'moderator-test-uid',
        protectedFirebaseUids: ['moderator-test-uid', protectedDetails.firebaseUid],
        status: 'SUSPENDED',
      }, async (callback) => callback(client)),
      (error) => error.code === 'PROTECTED_ADMIN_TARGET'
    );

    const restoredAccount = await admin.setAccountStatus({
      userId: target.id,
      adminFirebaseUid: 'moderator-test-uid',
      protectedFirebaseUids: ['moderator-test-uid', protectedDetails.firebaseUid],
      status: 'ACTIVE',
      note: 'Appeal accepted',
    }, async (callback) => callback(client));
    assert.equal(restoredAccount.account_status, 'ACTIVE');
    assert.equal(
      await findAccountStatusByFirebaseUid(targetDetails.firebaseUid, client),
      'ACTIVE'
    );
    assert.equal((await admin.listAudit({ limit: 20, offset: 0 }, client)).length, 6);
    await client.query(
      'SET CONSTRAINTS users_account_status_requires_audit IMMEDIATE'
    );

    throw new Error('ROLLBACK_MODERATION_TEST');
  }).catch((error) => {
    if (error.message !== 'ROLLBACK_MODERATION_TEST') throw error;
  });
});
