'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createFirebaseCommunityRelay } = require('../src/services/firebase-community-relay');

test('relays only new events across instances and unsubscribes from Firebase', async () => {
  const post = '00000000-0000-4000-8000-000000000001';
  const subscribers = new Set();
  let value = { type: 'reaction', origin: 'old', nonce: 'old' };
  const snapshot = () => ({ val: () => value });
  function database() {
    return {
      ref(name) {
        assert.equal(name, `medimate/community-events/${post}`);
        return {
          on(event, fn) { assert.equal(event, 'value'); subscribers.add(fn); fn(snapshot()); },
          off(event, fn) { assert.equal(event, 'value'); subscribers.delete(fn); },
          async set(payload) {
            assert.deepEqual(Object.keys(payload).sort(), ['nonce', 'origin', 'type']);
            value = payload;
            for (const subscriber of [...subscribers]) subscriber(snapshot());
          },
        };
      },
    };
  }
  const config = { url: 'https://synthetic.firebaseio.com', database };
  const sender = createFirebaseCommunityRelay(config);
  const receiver = createFirebaseCommunityRelay(config);
  const calls = [];
  const unlistenSender = sender.subscribe(post, type => calls.push(`sender:${type}`));
  const unlistenReceiver = receiver.subscribe(post, type => calls.push(`receiver:${type}`));
  assert.deepEqual(calls, []);
  await sender.publish(post, 'comment');
  assert.deepEqual(calls, ['receiver:comment']);
  unlistenReceiver();
  unlistenSender();
  assert.equal(subscribers.size, 0);
});
