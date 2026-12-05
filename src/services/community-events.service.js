'use strict';

// In-process events: no extra package or schema migration required.
// Multi-process deployments must use distributed pub/sub instead.
const listeners = new Map();
let totalSubscriptions = 0;
const MAX_PER_POST = 40;
const MAX_TOTAL = 400;

function subscribe(postId, listener) {
  if (typeof postId !== 'string' || typeof listener !== 'function') {
    throw new TypeError('Invalid Community subscription');
  }
  let group = listeners.get(postId);
  if (!group) {
    group = new Set();
    listeners.set(postId, group);
  }
  if (group.size >= MAX_PER_POST || totalSubscriptions >= MAX_TOTAL) {
    if (group.size === 0) listeners.delete(postId);
    const error = new Error('Community stream capacity exceeded');
    error.status = 503;
    throw error;
  }
  group.add(listener);
  totalSubscriptions++;
  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    group.delete(listener);
    totalSubscriptions--;
    if (!group.size) listeners.delete(postId);
  };
}

function publish(postId, type) {
  const group = listeners.get(postId);
  if (!group) return;
  for (const listener of [...group]) {
    try { listener({ type }); } catch (_) { /* isolate listeners */ }
  }
}

module.exports = { subscribe, publish };
