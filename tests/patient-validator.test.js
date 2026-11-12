'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  createPatientSchema,
  updatePatientSchema,
} = require('../src/validators/patient.validator');

test('Patient profile validation', async (t) => {
  await t.test('accepts a valid profile', () => {
    const result = createPatientSchema.parse({
      display_name: 'Test Patient',
      relationship: 'SELF',
      date_of_birth: '2000-02-29',
    });

    assert.equal(result.display_name, 'Test Patient');
    assert.equal(result.timezone, 'Asia/Dhaka');
  });

  await t.test('rejects invalid relationship', () => {
    assert.equal(
      createPatientSchema.safeParse({
        display_name: 'Test Patient',
        relationship: 'FRIEND',
      }).success,
      false
    );
  });

  await t.test('rejects impossible birth date', () => {
    assert.equal(
      createPatientSchema.safeParse({
        display_name: 'Test Patient',
        relationship: 'SELF',
        date_of_birth: '2025-02-30',
      }).success,
      false
    );
  });

  await t.test('rejects an invalid timezone', () => {
    assert.equal(
      createPatientSchema.safeParse({
        display_name: 'Test Patient',
        relationship: 'SELF',
        timezone: 'Invalid/Timezone',
      }).success,
      false
    );
  });

  await t.test('rejects client-supplied user_id', () => {
    assert.equal(
      createPatientSchema.safeParse({
        display_name: 'Test Patient',
        relationship: 'SELF',
        user_id: 'attacker-controlled',
      }).success,
      false
    );
  });

  await t.test('rejects empty updates', () => {
    assert.equal(
      updatePatientSchema.safeParse({}).success,
      false
    );
  });

  await t.test('allows clearing optional medical data', () => {
    const result = updatePatientSchema.parse({
      allergies: null,
      medical_conditions: null,
    });

    assert.equal(result.allergies, null);
    assert.equal(result.medical_conditions, null);
  });
});
