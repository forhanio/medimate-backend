'use strict';

const { randomUUID } = require('node:crypto');
const { getDatabaseWithUrl } = require('firebase-admin/database');
const { getFirebaseApp } = require('../config/firebase-admin');

const postIdFormat = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function createFirebaseCommunityRelay({
  url = process.env.FIREBASE_COMMUNITY_EVENTS_DATABASE_URL,
  database = (origin) => getDatabaseWithUrl(origin, getFirebaseApp()),
  namespace = 'community-events',
  eventTypes = new Set(['comment', 'reaction']),
  replayLatest = false,
} = {}) {
  if (!url) return null;
  if (!/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.(?:firebaseio\.com|firebasedatabase\.app)\/?$/.test(url)) {
    throw new Error('Invalid Firebase Realtime Database URL');
  }
  const instance = randomUUID();
  const ref = (id) => database(url).ref(`medimate/${namespace}/${id}`);
  return {
    async publish(postId, type) {
      if (!postIdFormat.test(postId) || !eventTypes.has(type)) return;
      await ref(postId).set({ origin: instance, type, nonce: randomUUID() });
    },
    subscribe(postId, receive) {
      if (!postIdFormat.test(postId)) return () => {};
      const channel = ref(postId);
      let initial = true;
      const listener = (snapshot) => {
        const value = snapshot.val();
        const shouldDeliver = !initial || replayLatest;
        initial = false;
        if (shouldDeliver && value && value.origin !== instance && eventTypes.has(value.type)) {
          receive(value.type);
        }
      };
      channel.on('value', listener, () => {});
      return () => channel.off('value', listener);
    },
  };
}

module.exports = { createFirebaseCommunityRelay };
