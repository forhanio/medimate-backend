'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createPharmacyRouter } = require('../src/routes/pharmacy.routes');
const {
  createReviewSchema, listPharmaciesQuerySchema,
} = require('../src/validators/pharmacy.validator');
const pharmacyRepo = require('../src/repositories/pharmacy.repository');

const ID = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';

async function withApp(repository, work, authMiddleware = (req, res, next) => {
  req.auth = { uid: 'verified-firebase-uid' }; next();
}) {
  const app = express();
  app.use(express.json());
  app.use('/api/pharmacies', createPharmacyRouter({
    repository,
    authMiddleware,
    findUser: async () => ({ id: USER }),
  }));
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise(resolve => server.once('listening', resolve));
    return await work(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  }
}

function fakeRepo() {
  return {
    listActivePharmacies: async () => [],
    findActivePharmacyById: async id => ({ id, name: 'Example Pharmacy' }),
    listReviewsForPharmacy: async () => [],
    createReview: async (pharmacyId, userId, data) => ({
      id: ID, pharmacy_id: pharmacyId, rating: data.rating,
      review_text: data.review_text ?? null,
    }),
  };
}

test('validation rejects invalid rating, empty search, unknown fields', () => {
  assert.equal(createReviewSchema.safeParse({ rating: 0 }).success, false);
  assert.equal(createReviewSchema.safeParse({ rating: 6 }).success, false);
  assert.equal(createReviewSchema.safeParse({ rating: '5' }).success, false);
  assert.equal(createReviewSchema.safeParse({ rating: 4, user_id: USER }).success, false);
  assert.equal(listPharmaciesQuerySchema.safeParse({ search: ' ' }).success, false);
  assert.equal(createReviewSchema.safeParse({ rating: 5, review_text: ' Good ' }).data.review_text, 'Good');
});

test('anonymous GET returns empty pharmacy list', async () => {
  await withApp(fakeRepo(), async base => {
    const response = await fetch(`${base}/api/pharmacies`);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, []);
  });
});

test('rejects malformed ID and unknown query values', async () => {
  await withApp(fakeRepo(), async base => {
    assert.equal((await fetch(`${base}/api/pharmacies/bad`)).status, 400);
    assert.equal((await fetch(`${base}/api/pharmacies?unexpected=x`)).status, 400);
    assert.equal((await fetch(`${base}/api/pharmacies?limit=101`)).status, 400);
  });
});

test('POST rejects invalid rating and user_id spoofing', async () => {
  await withApp(fakeRepo(), async base => {
    for (const body of [{ rating: 0 }, { rating: 5, user_id: USER }]) {
      const response = await fetch(`${base}/api/pharmacies/${ID}/reviews`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 422);
    }
  });
});

test('POST uses authenticated PostgreSQL account, not request body identity', async () => {
  let seen = null;
  const repository = fakeRepo();
  repository.createReview = async (...args) => {
    seen = args;
    return { id: ID, rating: 5 };
  };
  await withApp(repository, async base => {
    const response = await fetch(`${base}/api/pharmacies/${ID}/reviews`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rating: 5 }),
    });
    assert.equal(response.status, 201);
    assert.equal(seen[0], ID);
    assert.equal(seen[1], USER);
  });
});

test('POST requires authentication middleware', async () => {
  await withApp(fakeRepo(), async base => {
    const response = await fetch(`${base}/api/pharmacies/${ID}/reviews`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rating: 4 }),
    });
    assert.equal(response.status, 401);
  }, (_req, res) => res.status(401).json({ success: false }));
});

test('duplicate review maps to conflict', async () => {
  const repository = fakeRepo();
  repository.createReview = async () => {
    const err = new Error('unique violation'); err.code = '23505'; throw err;
  };
  await withApp(repository, async base => {
    const response = await fetch(`${base}/api/pharmacies/${ID}/reviews`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rating: 4 }),
    });
    assert.equal(response.status, 409);
    assert.doesNotMatch(JSON.stringify(await response.json()), /unique violation/);
  });
});

test('repository filters inactive pharmacies and parameterizes search', async () => {
  let sql, values;
  await pharmacyRepo.listActivePharmacies({ city: 'Dhaka', search: "x' OR 1=1--", limit: 20, offset: 0 }, {
    query: async (q, v) => { sql = q; values = v; return { rows: [] }; },
  });
  assert.match(sql, /p\.is_active = TRUE/);
  assert.match(sql, /\$2::text/);
  assert.equal(values[1], "x' OR 1=1--");
  assert.equal(sql.includes(values[1]), false);
});

test('repository returns no write result for inactive or missing pharmacy', async () => {
  let sql, values;
  const result = await pharmacyRepo.createReview(ID, USER, { rating: 5 }, {
    query: async (q, v) => { sql = q; values = v; return { rows: [] }; },
  });
  assert.equal(result, null);
  assert.match(sql, /p\.is_active = TRUE/);
  assert.deepEqual(values, [ID, USER, 5, null]);
});
