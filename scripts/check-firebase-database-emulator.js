'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getDatabaseWithUrl } = require('firebase-admin/database');
const { createFirebaseCommunityRelay } = require('../src/services/firebase-community-relay');

const project = 'demo-medimate-r4';
const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if (!/^127\.0\.0\.1:\d{2,5}$/.test(host ?? '') ||
    process.env.GCLOUD_PROJECT !== project) {
  console.error('Run only against the local demo-medimate-r4 Database emulator.');
  process.exit(2);
}

const url = `https://${project}-default-rtdb.firebaseio.com`;
const writer = initializeApp({ projectId: project }, 'fixture-writer');
const viewer = initializeApp({ projectId: project }, 'fixture-viewer');
const writerDb = getDatabaseWithUrl(url, writer);
const viewerDb = getDatabaseWithUrl(url, viewer);
const id = randomUUID();
const unsubscribers = [];
// Guard against a stopped emulator without printing SDK request data.
const deadline = setTimeout(() => {
  console.error('FAIL local Firebase Database fixture timed out');
  process.exit(1);
}, 12000);

async function run() {
  const viewerCommunity = createFirebaseCommunityRelay({ url, database: () => viewerDb });
  const writerCommunity = createFirebaseCommunityRelay({ url, database: () => writerDb });
  const ratings = { namespace: 'pharmacy-rating-events', eventTypes: new Set(['rating-changed']), replayLatest: true };
  const viewerRatings = createFirebaseCommunityRelay({ ...ratings, url, database: () => viewerDb });
  const writerRatings = createFirebaseCommunityRelay({ ...ratings, url, database: () => writerDb });
  const community = [];
  const rating = [];
  const nextCommunity = Promise.withResolvers();
  const nextReaction = Promise.withResolvers();
  const nextRating = Promise.withResolvers();
  unsubscribers.push(viewerCommunity.subscribe(id, type => {
    community.push(type);
    if (type === 'comment') nextCommunity.resolve();
    if (type === 'reaction') nextReaction.resolve();
  }));
  unsubscribers.push(viewerRatings.subscribe(id, type => {
    rating.push(type);
    nextRating.resolve();
  }));
  await viewerDb.ref(`medimate/community-events/${id}`).once('value');
  await writerCommunity.publish(id, 'comment');
  await nextCommunity.promise;
  await writerCommunity.publish(id, 'reaction');
  await nextReaction.promise;
  await writerRatings.publish(id, 'rating-changed');
  await nextRating.promise;
  assert.deepEqual(community, ['comment', 'reaction']);
  assert.deepEqual(rating, ['rating-changed']);

  const latest = Promise.withResolvers();
  unsubscribers.push(viewerRatings.subscribe(id, latest.resolve));
  assert.equal(await latest.promise, 'rating-changed');
  console.log('PASS Firebase Database emulator transmits comments, reactions and ratings across two clients in separate channels');
}

run().catch(error => {
  console.error('FAIL Firebase Database emulator contract:', error.name);
  process.exitCode = 1;
}).finally(async () => {
  for (const remove of unsubscribers) remove();
  await Promise.allSettled([deleteApp(writer), deleteApp(viewer)]);
  clearTimeout(deadline);
});
