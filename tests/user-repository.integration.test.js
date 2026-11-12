'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const { pool } = require('../src/config/database');
const { query } = require('../src/database/query');
const { withTransaction } = require('../src/database/transaction');

const {
  createUser,
  findUserById,
  findUserByEmail,
  findUserByUsername,
  syncFirebaseUser,
} = require('../src/repositories/user.repository');

const ROLLBACK_SIGNAL = Symbol('ROLLBACK_TEST');

function makeUser() {
  const suffix = randomUUID().replace(/-/g, '').slice(0, 16);

  return {
    username: `it_${suffix}`,
    email: `it_${suffix}@example.invalid`,
    firebaseUid: randomUUID(),
  };
}

// Always roll back test writes, even when assertions succeed.
async function runAndRollback(callback) {
  let completed = false;

  try {
    await withTransaction(async (client) => {
      await callback(client);
      completed = true;
      throw ROLLBACK_SIGNAL;
    });
  } catch (error) {
    if (error !== ROLLBACK_SIGNAL || !completed) {
      throw error;
    }
  }
}

test('User repository PostgreSQL integration', async (t) => {
  t.after(async () => {
    await pool.end();
  });

  await t.test(
    'creates and retrieves a user within one transaction',
    async () => {
      const input = makeUser();
      let createdId;

      await runAndRollback(async (client) => {
        const created = await createUser(input, client);
        createdId = created.id;

        assert.ok(createdId);
        assert.equal(created.username, input.username);
        assert.equal(created.email, input.email);
        assert.equal(created.is_verified, false);

        // Sensitive columns must not be returned.
        assert.equal(
          Object.hasOwn(created, 'password_hash'),
          false
        );
        assert.equal(
          Object.hasOwn(created, 'firebase_uid'),
          false
        );

        const byId = await findUserById(
          createdId,
          client
        );

        const byEmail = await findUserByEmail(
          input.email.toUpperCase(),
          client
        );

        const byUsername = await findUserByUsername(
          input.username.toUpperCase(),
          client
        );

        assert.equal(byId.id, createdId);
        assert.equal(byEmail.id, createdId);
        assert.equal(byUsername.id, createdId);
      });

      const afterRollback = await query(
        'SELECT COUNT(*)::int AS total FROM public.users WHERE id = $1',
        [createdId]
      );

      assert.equal(afterRollback.rows[0].total, 0);
    }
  );

  await t.test(
    'returns null when a user does not exist',
    async () => {
      const missingId = randomUUID();

      const result = await findUserById(missingId);

      assert.equal(result, null);
    }
  );

  await t.test(
    'rejects case-insensitive duplicate email',
    async () => {
      const first = makeUser();
      const second = makeUser();

      await runAndRollback(async (client) => {
        await createUser(first, client);

        await assert.rejects(
          createUser(
            {
              ...second,
              email: first.email.toUpperCase(),
            },
            client
          ),
          (error) => error.code === '23505'
        );
      });

      const afterRollback = await query(
        'SELECT COUNT(*)::int AS total FROM public.users WHERE email = $1',
        [first.email]
      );

      assert.equal(afterRollback.rows[0].total, 0);
    }
  );

  await t.test(
    'synchronizes a Firebase user idempotently',
    async () => {
      const input = makeUser();

      await runAndRollback(async (client) => {
        const first = await syncFirebaseUser(input, client);
        const second = await syncFirebaseUser(input, client);

        assert.equal(first.id, second.id);
        assert.equal(first.email, input.email);
        assert.equal(first.is_verified, true);
        assert.ok(first.username.startsWith('fb_'));

        const count = await client.query(
          'SELECT COUNT(*)::int AS total FROM public.users WHERE id = $1',
          [first.id]
        );

        assert.equal(count.rows[0].total, 1);
      });
    }
  );

  await t.test(
    'updates email for an existing Firebase UID',
    async () => {
      const input = makeUser();
      const newEmail = `updated_${randomUUID()}@example.invalid`;

      await runAndRollback(async (client) => {
        const first = await syncFirebaseUser(input, client);

        const updated = await syncFirebaseUser({
          ...input,
          email: newEmail.toUpperCase(),
        }, client);

        assert.equal(updated.id, first.id);
        assert.equal(updated.email, newEmail);
        assert.equal(updated.is_verified, true);
      });
    }
  );

  await t.test(
    'does not link another Firebase UID by matching email',
    async () => {
      const first = makeUser();
      const second = makeUser();

      await runAndRollback(async (client) => {
        await syncFirebaseUser(first, client);

        await assert.rejects(
          syncFirebaseUser({
            firebaseUid: second.firebaseUid,
            email: first.email,
          }, client),
          (error) => error.code === '23505'
        );
      });
    }
  );

});
