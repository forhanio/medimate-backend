'use strict';

const { crystalAdherenceXml } = require('../src/services/crystal-adherence-export');

process.stdout.write(crystalAdherenceXml('2026-11', [
  { day: '2026-11-03', taken: 3, missed: 1, skipped: 0 },
  { day: '2026-11-04', taken: 2, missed: 0, skipped: 1 },
  { day: '2026-11-05', taken: 1, missed: 2, skipped: 1 },
]));
