'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const { pool } = require('../src/config/database');
const {
  withTransaction,
} = require('../src/database/transaction');
const {
  createUser,
} = require('../src/repositories/user.repository');
const {
  createPatient,
} = require('../src/repositories/patient.repository');
const {
  createPrescriptionForUser,
  listPrescriptionsForPatient,
  findPrescriptionByIdForUser,
} = require('../src/repositories/prescription.repository');

function makeTestUser() {
  const suffix = randomUUID().replace(/-/g, '').slice(0, 20);

  return {
    username: `prx_${suffix}`,
    email: `prx_${suffix}@example.invalid`,
    firebaseUid: randomUUID(),
  };
}

async function rollbackAfter(callback) {
  const marker = new Error('ROLLBACK_PRESCRIPTION_TEST');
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
      display_name: 'Synthetic Prescription Test Patient',
      relationship: 'OTHER',
      timezone: 'Asia/Dhaka',
    },
    client
  );

  return { owner, other, patient };
}

function prescriptionInput(patientId, overrides = {}) {
  return {
    patient_profile_id: patientId,
    file_key: randomUUID().replace(/-/g, ''),
    original_filename: 'synthetic-prescription.pdf',
    mime_type: 'application/pdf',
    file_size_bytes: 128,
    prescription_date: '2026-11-15',
    ...overrides,
  };
}

test('Prescription repository PostgreSQL integration', async (t) => {
  t.after(async () => {
    await pool.end();
  });

  await t.test(
    'creates and retrieves metadata for an owned patient',
    async () => {
      await rollbackAfter(async (client) => {
        const { owner, patient } =
          await createFixture(client);

        const input = prescriptionInput(patient.id);

        const created = await createPrescriptionForUser(
          owner.id,
          input,
          client
        );

        assert.ok(created.id);
        assert.equal(
          created.patient_profile_id,
          patient.id
        );
        assert.equal(created.file_key, input.file_key);
        assert.equal(created.mime_type, 'application/pdf');
        assert.equal(created.file_size_bytes, '128');
        assert.equal(
          created.prescription_date,
          '2026-11-15'
        );

        const found = await findPrescriptionByIdForUser(
          created.id,
          owner.id,
          client
        );

        assert.equal(found.id, created.id);
      });
    }
  );

  await t.test(
    'rejects creation for an unowned patient',
    async () => {
      await rollbackAfter(async (client) => {
        const { other, patient } =
          await createFixture(client);

        const result = await createPrescriptionForUser(
          other.id,
          prescriptionInput(patient.id),
          client
        );

        assert.equal(result, null);
      });
    }
  );

  await t.test(
    'isolates prescription reads and lists by owner',
    async () => {
      await rollbackAfter(async (client) => {
        const { owner, other, patient } =
          await createFixture(client);

        const created = await createPrescriptionForUser(
          owner.id,
          prescriptionInput(patient.id),
          client
        );

        const ownerList = await listPrescriptionsForPatient(
          patient.id,
          owner.id,
          client
        );

        const otherList = await listPrescriptionsForPatient(
          patient.id,
          other.id,
          client
        );

        const denied = await findPrescriptionByIdForUser(
          created.id,
          other.id,
          client
        );

        assert.equal(ownerList.length, 1);
        assert.equal(ownerList[0].id, created.id);
        assert.deepEqual(otherList, []);
        assert.equal(denied, null);
      });
    }
  );

  await t.test(
    'supports nullable optional metadata',
    async () => {
      await rollbackAfter(async (client) => {
        const { owner, patient } =
          await createFixture(client);

        const created = await createPrescriptionForUser(
          owner.id,
          prescriptionInput(patient.id, {
            original_filename: null,
            prescription_date: null,
          }),
          client
        );

        assert.equal(created.original_filename, null);
        assert.equal(created.prescription_date, null);
      });
    }
  );

  await t.test(
    'rejects invalid file sizes using database constraint',
    async () => {
      await rollbackAfter(async (client) => {
        const { owner, patient } =
          await createFixture(client);

        await assert.rejects(
          createPrescriptionForUser(
            owner.id,
            prescriptionInput(patient.id, {
              file_size_bytes: 0,
            }),
            client
          ),
          (error) => error.code === '23514'
        );
      });
    }
  );
});
