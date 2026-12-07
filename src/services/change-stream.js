'use strict';

function streamChanges(req, res, { events, id, eventName }) {
  let heartbeat;
  let streaming = false;
  const unsubscribe = events.subscribe(id, ({ type }) => {
    if (streaming) write(`event: ${eventName}\ndata: ${JSON.stringify({ type })}\n\n`);
  });

  function cleanup() {
    clearInterval(heartbeat);
    unsubscribe();
  }

  function write(frame) {
    if (res.destroyed || res.writableEnded) return cleanup();
    try {
      // Change events are invalidation hints. A slow client can reconnect and re-read.
      if (!res.write(frame)) {
        cleanup();
        res.end();
      }
    } catch (_) {
      cleanup();
    }
  }

  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
  });
  req.once('aborted', cleanup);
  res.once('close', cleanup);
  res.flushHeaders?.();
  streaming = true;
  heartbeat = setInterval(() => write(': keepalive\n\n'), 25000);
  heartbeat.unref?.();
  write('event: ready\ndata: {}\n\n');
}

module.exports = { streamChanges };
