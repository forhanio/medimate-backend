'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const { pool } = require('../src/config/database');
const { withTransaction } = require('../src/database/transaction');

const {
  createUser,
} = require('../src/repositories/user.repository');

const {
  createPatient,
  listPatientsByUserId,
  findPatientByIdForUser,
  updatePatientForUser,
  deleteFamilyPatientForUser,
} = require('../src/repositories/patient.repository');

function makeTestUser() {
  const suffix = randomUUID().replace(/-/g, '').slice(0, 20);

  return {
    username: `pt_${suffix}`,
    email: `pt_${suffix}@example.invalid`,
    firebaseUid: randomUUID(),
  };
}

async function rollbackAfter(callback) {
  const rollbackMarker = new Error('ROLLBACK_TEST_TRANSACTION');
  let result;

  await assert.rejects(
    withTransaction(async (client) => {
      result = await callback(client);
      throw rollbackMarker;
    }),
    (error) => error === rollbackMarker
  );

  return result;
}

test('Patient repository PostgreSQL integration', async (t) => {
  t.after(async () => {
    await pool.end();
  });

  await t.test(
    'creates and lists patient profiles for the owner',
    async () => {
      await rollbackAfter(async (client) => {
        const user = await createUser(makeTestUser(), client);

        const patient = await createPatient(
          user.id,
          {
            display_name: 'Test Patient',
            relationship: 'SELF',
            date_of_birth: '2000-02-29',
            timezone: 'Asia/Dhaka',
          },
          client
        );

        assert.ok(patient.id);
        assert.equal(patient.user_id, user.id);
        assert.equal(patient.date_of_birth, '2000-02-29');

        const patients = await listPatientsByUserId(
          user.id,
          client
        );

        assert.equal(patients.length, 1);
        assert.equal(patients[0].id, patient.id);
      });
    }
  );

  await t.test(
    'prevents another user from reading the patient',
    async () => {
      await rollbackAfter(async (client) => {
        const owner = await createUser(makeTestUser(), client);
        const other = await createUser(makeTestUser(), client);

        const patient = await createPatient(
          owner.id,
          {
            display_name: 'Private Patient',
            relationship: 'CHILD',
          },
          client
        );

        const unauthorized = await findPatientByIdForUser(
          patient.id,
          other.id,
          client
        );

        const otherList = await listPatientsByUserId(
          other.id,
          client
        );

        assert.equal(unauthorized, null);
        assert.deepEqual(otherList, []);
      });
    }
  );

  await t.test(
    'allows owner updates and rejects cross-user updates',
    async () => {
      await rollbackAfter(async (client) => {
        const owner = await createUser(makeTestUser(), client);
        const other = await createUser(makeTestUser(), client);

        const patient = await createPatient(
          owner.id,
          {
            display_name: 'Original Name',
            relationship: 'MOTHER',
          },
          client
        );

        const denied = await updatePatientForUser(
          patient.id,
          other.id,
          { display_name: 'Unauthorized Change' },
          client
        );

        assert.equal(denied, null);

        const updated = await updatePatientForUser(
          patient.id,
          owner.id,
          {
            display_name: 'Updated Name',
            allergies: 'None reported',
          },
          client
        );

        assert.equal(updated.display_name, 'Updated Name');
        assert.equal(updated.allergies, 'None reported');
        assert.equal(updated.user_id, owner.id);
      });
    }
  );

  await t.test(
    'rejects duplicate SELF profiles for the same user',
    async () => {
      const error = await rollbackAfter(async (client) => {
        const user = await createUser(makeTestUser(), client);

        await createPatient(
          user.id,
          {
            display_name: 'First Self',
            relationship: 'SELF',
          },
          client
        );

        try {
          await createPatient(
            user.id,
            {
              display_name: 'Second Self',
              relationship: 'SELF',
            },
            client
          );
        } catch (databaseError) {
          // Unique-constraint failure aborts the transaction.
          // The outer helper will roll it back.
          return databaseError;
        }

        throw new Error(
          'Expected database uniqueness constraint to reject duplicate SELF'
        );
      });

      assert.equal(error.code, '23505');
    }
  );

  await t.test(
    'deletes an owned family profile without linked medical records',
    async () => {
      await rollbackAfter(async (client) => {
        const owner = await createUser(makeTestUser(), client);
        const other = await createUser(makeTestUser(), client);
        const self = await createPatient(
          owner.id,
          {
            display_name: 'Owner Self Profile',
            relationship: 'SELF',
          },
          client
        );
        const patient = await createPatient(
          owner.id,
          {
            display_name: 'Empty Family Profile',
            relationship: 'CHILD',
          },
          client
        );

        assert.equal(
          await deleteFamilyPatientForUser(
            self.id,
            owner.id,
            client
          ),
          null
        );
        assert.deepEqual(
          await deleteFamilyPatientForUser(
            patient.id,
            other.id,
            client
          ),
          null
        );
        assert.deepEqual(
          await deleteFamilyPatientForUser(
            patient.id,
            owner.id,
            client
          ),
          { id: patient.id }
        );
      });
    }
  );
});
