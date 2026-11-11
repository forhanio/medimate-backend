'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createUserSchema,
  usernameSchema,
  emailSchema,
  userIdSchema,
} = require('../src/validators/user.validator');

test('User input validation', async (t) => {
  await t.test('accepts valid Firebase user data', () => {
    const result = createUserSchema.safeParse({
      username: 'medimate_user',
      email: 'USER@EXAMPLE.COM',
      firebaseUid: 'firebase-test-123',
    });

    assert.equal(result.success, true);
    assert.equal(result.data.email, 'user@example.com');
  });

  await t.test('rejects invalid username', () => {
    const result = usernameSchema.safeParse(
      'invalid username!'
    );

    assert.equal(result.success, false);
  });

  await t.test('rejects invalid email', () => {
    const result = emailSchema.safeParse(
      'not-an-email'
    );

    assert.equal(result.success, false);
  });

  await t.test('requires authentication identity', () => {
    const result = createUserSchema.safeParse({
      username: 'medimate_user',
      email: 'user@example.com',
    });

    assert.equal(result.success, false);
  });

  await t.test('rejects unknown fields', () => {
    const result = createUserSchema.safeParse({
      username: 'medimate_user',
      email: 'user@example.com',
      firebaseUid: 'firebase-test-123',
      isAdmin: true,
    });

    assert.equal(result.success, false);
  });

  await t.test('validates UUID format', () => {
    const valid = userIdSchema.safeParse(
      '550e8400-e29b-41d4-a716-446655440000'
    );

    const invalid = userIdSchema.safeParse(
      'invalid-uuid'
    );

    assert.equal(valid.success, true);
    assert.equal(invalid.success, false);
  });
});
