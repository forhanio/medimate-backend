'use strict';

const MAX_PER_RESOURCE = 40;
const MAX_TOTAL = 400;

function createChangeEvents({ relay } = {}) {
  const resources = new Map();
  let total = 0;

  function deliver(id, type) {
    const entry = resources.get(id);
    if (!entry) return;
    for (const listener of [...entry.listeners]) {
      try { listener({ type }); } catch (_) { /* isolate subscribers */ }
    }
  }

  function subscribe(id, listener) {
    if (typeof id !== 'string' || typeof listener !== 'function') {
      throw new TypeError('Invalid change subscription');
    }
    let entry = resources.get(id);
    if (entry?.listeners.size >= MAX_PER_RESOURCE || total >= MAX_TOTAL) {
      throw Object.assign(new Error('Event stream capacity exceeded'), { status: 503 });
    }
    if (!entry) {
      entry = { listeners: new Set() };
      resources.set(id, entry);
      try {
        entry.unsubscribeRemote = relay?.subscribe(id, type => deliver(id, type));
      } catch (_) {
        // In-process updates still work when the optional relay is unavailable.
      }
    }
    // Keep each subscription independently removable, even for a reused callback.
    const registration = event => listener(event);
    entry.listeners.add(registration);
    total++;
    return () => {
      if (!entry.listeners.delete(registration)) return;
      total--;
      if (entry.listeners.size) return;
      resources.delete(id);
      entry.unsubscribeRemote?.();
    };
  }

  function publish(id, type) {
    deliver(id, type);
    // Relay delivery cannot change the result of the database write.
    if (relay) Promise.resolve().then(() => relay.publish(id, type)).catch(() => {});
  }

  return { subscribe, publish };
}

module.exports = { createChangeEvents };
