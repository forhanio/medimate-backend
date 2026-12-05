'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const { pool } = require('../src/config/database');
const { withTransaction } = require('../src/database/transaction');
const {
  assertCurrentDatabase,
  getDisposableIntegrationDatabaseName,
} = require('./helpers/integration-database');

const {
  createUser,
} = require('../src/repositories/user.repository');

const {
  createPatient,
} = require('../src/repositories/patient.repository');

const {
  createMedicine,
  listMedicinesForPatient,
  findMedicineByIdForUser,
  updateMedicineForUser,
  deactivateMedicineForUser,
} = require('../src/repositories/medicine.repository');

function makeTestUser() {
  const suffix = randomUUID().replace(/-/g, '').slice(0, 20);

  return {
    username: `med_${suffix}`,
    email: `med_${suffix}@example.invalid`,
    firebaseUid: randomUUID(),
  };
}

async function rollbackAfter(callback) {
  const marker = new Error('ROLLBACK_MEDICINE_TEST');
  let result;

  await assert.rejects(
    withTransaction(async (client) => {
      result = await callback(client);
      throw marker;
    }),
    (error) => error === marker
  );

  return result;
}

async function createFixture(client) {
  const owner = await createUser(makeTestUser(), client);
  const other = await createUser(makeTestUser(), client);

  const patient = await createPatient(
    owner.id,
    {
      display_name: 'Synthetic Medicine Test Patient',
      relationship: 'OTHER',
      timezone: 'Asia/Dhaka',
    },
    client
  );

  return { owner, other, patient };
}

function medicineInput(patientId, overrides = {}) {
  return {
    patient_profile_id: patientId,
    name: 'Example Test Medicine',
    strength: '100 mg',
    dosage_form: 'Tablet',
    stock_quantity: 20.5,
    refill_threshold: 5,
    stock_unit: 'tablets',
    instructions: 'Synthetic test data only',
    ...overrides,
  };
}

test('Medicine repository PostgreSQL integration', async (t) => {
  t.after(async () => {
    await pool.end();
  });

  const expectedDatabase = getDisposableIntegrationDatabaseName();
  await assertCurrentDatabase(pool, expectedDatabase);

  await t.test(
    'creates and lists medicines for an owned patient',
    async () => {
      await rollbackAfter(async (client) => {
        const { owner, patient } = await createFixture(client);

        const medicine = await createMedicine(
          owner.id,
          medicineInput(patient.id),
          client
        );

        assert.ok(medicine.id);
        assert.equal(medicine.patient_profile_id, patient.id);
        assert.equal(medicine.name, 'Example Test Medicine');
        assert.equal(medicine.stock_quantity, '20.500');
        assert.equal(medicine.refill_threshold, '5.000');
        assert.equal(medicine.refill_needed, false);
        assert.equal(medicine.is_active, true);

        const medicines = await listMedicinesForPatient(
          patient.id,
          owner.id,
          client
        );

        assert.equal(medicines.length, 1);
        assert.equal(medicines[0].id, medicine.id);

        const found = await findMedicineByIdForUser(
          medicine.id,
          owner.id,
          client
        );

        assert.equal(found.id, medicine.id);
      });
    }
  );

  await t.test(
    'blocks medicine creation and reads for another user',
    async () => {
      await rollbackAfter(async (client) => {
        const { owner, other, patient } =
          await createFixture(client);

        const deniedCreate = await createMedicine(
          other.id,
          medicineInput(patient.id, {
            name: 'Unauthorized Medicine',
          }),
          client
        );

        assert.equal(deniedCreate, null);

        const medicine = await createMedicine(
          owner.id,
          medicineInput(patient.id),
          client
        );

        const deniedRead = await findMedicineByIdForUser(
          medicine.id,
          other.id,
          client
        );

        const deniedList = await listMedicinesForPatient(
          patient.id,
          other.id,
          client
        );

        assert.equal(deniedRead, null);
        assert.deepEqual(deniedList, []);

        const ownerList = await listMedicinesForPatient(
          patient.id,
          owner.id,
          client
        );

        assert.equal(ownerList.length, 1);
      });
    }
  );

  await t.test(
    'updates stock and deactivates an owned medicine',
    async () => {
      await rollbackAfter(async (client) => {
        const { owner, patient } = await createFixture(client);

        const medicine = await createMedicine(
          owner.id,
          medicineInput(patient.id),
          client
        );

        const updated = await updateMedicineForUser(
          medicine.id,
          owner.id,
          {
            name: 'Updated Example Medicine',
            stock_quantity: 9.125,
            refill_threshold: 10,
          },
          client
        );

        assert.equal(
          updated.name,
          'Updated Example Medicine'
        );
        assert.equal(updated.stock_quantity, '9.125');
        assert.equal(updated.refill_threshold, '10.000');
        assert.equal(updated.refill_needed, true);

        const deactivated = await deactivateMedicineForUser(
          medicine.id,
          owner.id,
          client
        );

        assert.equal(deactivated.is_active, false);
        assert.equal(deactivated.refill_needed, false);

        const found = await findMedicineByIdForUser(
          medicine.id,
          owner.id,
          client
        );

        assert.equal(found.is_active, false);
        assert.equal(found.refill_needed, false);
      });
    }
  );

  await t.test(
    'blocks cross-user updates and deactivation',
    async () => {
      await rollbackAfter(async (client) => {
        const { owner, other, patient } =
          await createFixture(client);

        const medicine = await createMedicine(
          owner.id,
          medicineInput(patient.id),
          client
        );

        const deniedUpdate = await updateMedicineForUser(
          medicine.id,
          other.id,
          { name: 'Unauthorized Update' },
          client
        );

        const deniedDeactivate =
          await deactivateMedicineForUser(
            medicine.id,
            other.id,
            client
          );

        assert.equal(deniedUpdate, null);
        assert.equal(deniedDeactivate, null);

        const original = await findMedicineByIdForUser(
          medicine.id,
          owner.id,
          client
        );

        assert.equal(
          original.name,
          'Example Test Medicine'
        );
        assert.equal(original.is_active, true);
      });
    }
  );

  await t.test(
    'rejects negative stock using database constraint',
    async () => {
      const databaseError = await rollbackAfter(
        async (client) => {
          const { owner, patient } =
            await createFixture(client);

          try {
            await createMedicine(
              owner.id,
              medicineInput(patient.id, {
                stock_quantity: -1,
              }),
              client
            );
          } catch (error) {
            // PostgreSQL marks the transaction as failed.
            // rollbackAfter will roll it back.
            return error;
          }

          throw new Error(
            'Expected stock constraint rejection'
          );
        }
      );

      assert.equal(databaseError.code, '23514');
      assert.equal(
        databaseError.constraint,
        'medicines_stock_nonnegative'
      );
    }
  );

  await t.test(
    'rejects update columns outside the allowlist',
    async () => {
      await rollbackAfter(async (client) => {
        const { owner, patient } = await createFixture(client);

        const medicine = await createMedicine(
          owner.id,
          medicineInput(patient.id),
          client
        );

        await assert.rejects(
          updateMedicineForUser(
            medicine.id,
            owner.id,
            { patient_profile_id: randomUUID() },
            client
          ),
          TypeError
        );

        const original = await findMedicineByIdForUser(
          medicine.id,
          owner.id,
          client
        );

        assert.equal(
          original.patient_profile_id,
          patient.id
        );
      });
    }
  );

  await t.test(
    'leaves refill alerts disabled when threshold is null',
    async () => {
      await rollbackAfter(async (client) => {
        const { owner, patient } = await createFixture(client);
        const medicine = await createMedicine(
          owner.id,
          medicineInput(patient.id, { refill_threshold: null }),
          client
        );

        assert.equal(medicine.refill_threshold, null);
        assert.equal(medicine.refill_needed, false);
      });
    }
  );

  await t.test(
    'rejects a negative refill threshold using the database constraint',
    async () => {
      const databaseError = await rollbackAfter(async (client) => {
        const { owner, patient } = await createFixture(client);

        try {
          await createMedicine(
            owner.id,
            medicineInput(patient.id, { refill_threshold: -1 }),
            client
          );
        } catch (error) {
          return error;
        }

        throw new Error('Expected refill threshold constraint rejection');
      });

      assert.equal(databaseError.code, '23514');
      assert.equal(
        databaseError.constraint,
        'medicines_refill_threshold_nonnegative'
      );
    }
  );
});
