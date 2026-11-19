'use strict';

require('dotenv').config({ quiet: true });

const { pool } = require('../src/config/database');

const {
  auditPrescriptionStorage,
} = require('../src/services/prescription-storage-audit.service');

async function main() {
  try {
    const report = await auditPrescriptionStorage();

    console.log('Prescription storage audit (read-only)');
    console.log(JSON.stringify(report, null, 2));

    const issues =
      report.missingFiles +
      report.orphanCandidates +
      report.duplicateReferences +
      report.invalidDatabaseKeys +
      report.unexpectedEntries;

    if (issues > 0) {
      console.log('Audit status: REVIEW_REQUIRED');
      process.exitCode = 2;
    } else {
      console.log('Audit status: NO_DISCREPANCIES_DETECTED');
    }
  } catch (_) {
    console.error('Prescription storage audit failed safely');
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main();
