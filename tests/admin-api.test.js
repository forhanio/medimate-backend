'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');
const { createAdminRouter } = require('../src/routes/admin.routes');
const {
  createRequireAdmin,
  parseAdminFirebaseUids,
} = require('../src/middleware/admin.middleware');
const { overview } = require('../src/repositories/admin.repository');

async function request({
  uid = 'admin-1',
  adminUids = new Set(['admin-1']),
  repository = { overview: async () => ({ users: 3 }) },
  method = 'GET',
  path = '/api/admin/overview',
  body,
} = {}) {
  const app = express();
  app.use(express.json());
  app.use('/api/admin', createAdminRouter({
    authMiddleware: (req, _res, next) => {
      if (uid) req.auth = { uid };
      return next();
    },
    adminMiddleware: createRequireAdmin({ adminFirebaseUids: adminUids }),
    adminFirebaseUids: adminUids,
    repository,
  }));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}${path}`,
      {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }
    );
    return {
      status: response.status,
      body: await response.json(),
      cacheControl: response.headers.get('cache-control'),
    };
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    );
  }
}

test('parses the admin UID allowlist without accepting empty entries', () => {
  assert.deepEqual(
    [...parseAdminFirebaseUids('admin-1, admin-2,,')],
    ['admin-1', 'admin-2']
  );
  assert.equal(parseAdminFirebaseUids('').size, 0);
});

test('requires a verified authenticated identity in server allowlist', async () => {
  assert.equal((await request({ uid: null })).status, 401);
  assert.equal((await request({ uid: 'ordinary-user' })).status, 403);
  assert.equal((await request({ adminUids: new Set() })).status, 403);
});

test('returns only read-only overview to allowlisted administrator', async () => {
  const result = await request({
    repository: {
      overview: async () => ({
        users: 3,
        patients: 4,
        medicines: 5,
        prescriptions: 6,
        dose_schedules: 7,
        dose_logs: 8,
        active_pharmacies: 9,
        community_posts: 10,
      }),
    },
  });
  assert.equal(result.status, 200);
  assert.equal(result.body.data.users, 3);
  assert.equal(result.body.data.community_posts, 10);
  assert.equal(result.cacheControl, 'no-store');
});

test('moderation routes require admin authorization and validate inputs', async () => {
  assert.equal((await request({
    uid: 'ordinary-user',
    path: '/api/admin/reports',
  })).status, 403);
  assert.equal((await request({
    path: '/api/admin/reports?unexpected=true',
  })).status, 400);
  assert.equal((await request({
    method: 'POST',
    path: '/api/admin/reports/not-a-uuid/resolve',
    body: { decision: 'DELETE' },
  })).status, 400);
});

test('resolves a report with verified admin UID and no-store queue response', async () => {
  let resolution;
  const repository = {
    overview: async () => ({}),
    listOpenReports: async () => [{ report_id: 'report-1' }],
    resolveReport: async (input) => {
      resolution = input;
      return { postId: 'post-1', status: 'ACTIONED' };
    },
  };
  const queue = await request({ path: '/api/admin/reports', repository });
  assert.equal(queue.status, 200);
  assert.equal(queue.cacheControl, 'no-store');
  assert.equal(queue.body.data[0].report_id, 'report-1');

  const result = await request({
    method: 'POST',
    path: '/api/admin/reports/11111111-1111-4111-8111-111111111111/resolve',
    body: { decision: 'HIDE', note: 'Policy violation' },
    repository,
  });
  assert.equal(result.status, 200);
  assert.equal(resolution.adminFirebaseUid, 'admin-1');
  assert.equal(resolution.decision, 'HIDE');
});

test('searches accounts with minimal fields and sets status as the authenticated admin', async () => {
  let updated;
  const repository = {
    overview: async () => ({}),
    searchAccounts: async ({ query }) => [{
      id: 'target-id',
      username: query,
      account_status: 'ACTIVE',
      created_at: '2026-12-05T00:00:00.000Z',
    }],
    setAccountStatus: async (input) => {
      updated = input;
      return {
        id: input.userId,
        username: 'target-user',
        account_status: input.status,
        changed: true,
      };
    },
  };
  const result = await request({
    path: '/api/admin/users?query=target',
    repository,
  });
  assert.equal(result.status, 200);
  assert.deepEqual(Object.keys(result.body.data[0]).sort(), [
    'account_status',
    'created_at',
    'id',
    'username',
  ]);
  const suspended = await request({
    method: 'PUT',
    path: '/api/admin/users/11111111-1111-4111-8111-111111111111/status',
    body: { status: 'SUSPENDED', note: 'Policy breach' },
    repository,
  });
  assert.equal(suspended.status, 200);
  assert.equal(updated.adminFirebaseUid, 'admin-1');
  assert.deepEqual(updated.protectedFirebaseUids, ['admin-1', 'admin-1']);
});

test('overview query returns aggregate counts and no user content', async () => {
  let sql;
  const result = await overview({
    query: async (statement) => {
      sql = statement;
      return {
        rows: [{
          users: '2',
          patients: '3',
          medicines: '4',
          prescriptions: '5',
          dose_schedules: '6',
          dose_logs: '7',
          active_pharmacies: '8',
          community_posts: '9',
        }],
      };
    },
  });
  assert.equal(result.users, 2);
  assert.equal(result.active_pharmacies, 8);
  assert.doesNotMatch(sql, /email|username|firebase_uid|content/i);
});
