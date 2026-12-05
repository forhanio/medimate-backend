'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const events = require('../src/services/community-events.service');
const { createCommunityController } = require('../src/controllers/community.controller');
const UUID = '115b591e-86c1-4b0b-bc62-0227e3e355c3';
const OTHER = 'ebca9b08-5d2f-4d05-91ef-54fe94c7e50a';

function response() {
  const res = new EventEmitter();
  res.statusCode = 200;
  res.status = function (code) { this.statusCode = code; return this; };
  res.set = function (headers) { this.headers = headers; return this; };
  res.json = function (body) { this.body = body; return this; };
  res.write = function (value) { this.chunks.push(value); return true; };
  res.flushHeaders = () => {};
  res.chunks = [];
  return res;
}
const repository = {
  async getPost(id) { return id === UUID ? { id } : null; },
  async createComment(id) { return { id: 'new-comment', post_id: id }; },
  async setReaction(id) { return { id: 'new-reaction', post_id: id, reaction_type: 'LIKE' }; },
};
const controller = createCommunityController({
  findUser: async () => ({ id: 'db-user' }), repository, events,
});

test('events are restricted to one post and cleanup is idempotent', () => {
  const observed = [];
  const close = events.subscribe(UUID, e => observed.push(e.type));
  events.publish(OTHER, 'comment');
  events.publish(UUID, 'comment');
  close(); close();
  events.publish(UUID, 'reaction');
  assert.deepEqual(observed, ['comment']);
});

test('unauthenticated event stream is rejected', async () => {
  const res = response();
  await controller.streamEvents({ params: { id: UUID } }, res);
  assert.equal(res.statusCode, 401);
  assert.equal(res.chunks.length, 0);
});

test('stream receives changes only after a successful write', async () => {
  const req = new EventEmitter();
  req.auth = { uid: 'firebase-user' };
  req.params = { id: UUID };
  const stream = response();
  await controller.streamEvents(req, stream);
  assert.equal(stream.statusCode, 200);
  assert.match(stream.headers['Content-Type'], /text\/event-stream/);
  assert.match(stream.chunks.join(''), /event: ready/);

  const comment = response();
  await controller.createComment({ auth: req.auth, params: req.params, body: { content: 'Hello' } }, comment);
  assert.equal(comment.statusCode, 201);
  assert.match(stream.chunks.join(''), /event: post-changed/);
  assert.match(stream.chunks.join(''), /"type":"comment"/);

  const reaction = response();
  await controller.setReaction({ auth: req.auth, params: req.params, body: { reaction_type: 'LIKE' } }, reaction);
  assert.equal(reaction.statusCode, 200);
  assert.match(stream.chunks.join(''), /"type":"reaction"/);
  const count = stream.chunks.length;
  stream.emit('close');
  events.publish(UUID, 'comment');
  assert.equal(stream.chunks.length, count);
});
