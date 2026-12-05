'use strict';
const { findUserByFirebaseUid } = require('../repositories/user.repository');
const reportRepository = require('../repositories/report.repository');
const { reportQuery } = require('../validators/report.validator');

function buildSummary(rows, from, to, patientId) {
  const totals = { TAKEN: 0, MISSED: 0, SKIPPED: 0 };
  const daily = new Map();
  for (const row of rows) {
    if (!Object.hasOwn(totals, row.status) || typeof row.day !== 'string' ||
        !Number.isSafeInteger(Number(row.count)) || Number(row.count) < 0) {
      throw new TypeError('Invalid report repository result');
    }
    const count = Number(row.count);
    totals[row.status] += count;
    const day = daily.get(row.day) ?? { day: row.day, taken: 0, missed: 0, skipped: 0 };
    day[row.status.toLowerCase()] += count;
    daily.set(row.day, day);
  }
  return {
    patient_id: patientId,
    from,
    to,
    basis: 'RECORDED_OUTCOMES_ONLY',
    explanation: 'Only explicitly recorded TAKEN, MISSED, and SKIPPED outcomes are counted. Unrecorded scheduled doses are not evaluated; this is not an adherence percentage.',
    taken: totals.TAKEN,
    missed: totals.MISSED,
    skipped: totals.SKIPPED,
    total_recorded: totals.TAKEN + totals.MISSED + totals.SKIPPED,
    daily: [...daily.values()].sort((a, b) => a.day.localeCompare(b.day)),
  };
}

function createReportController({ findUser = findUserByFirebaseUid, repository = reportRepository } = {}) {
  return {
    outcomes: async (req, res) => {
      const parsed = reportQuery.safeParse(req.query);
      if (!parsed.success) {
        return res.status(400).json({ success: false, message: 'Invalid report query',
          errors: parsed.error.issues.map(i => ({ field: i.path.join('.'), message: i.message })) });
      }
      try {
        const uid = req.auth?.uid;
        if (!uid) return res.status(401).json({ success: false, message: 'Authentication required' });
        const user = await findUser(uid);
        if (!user?.id) return res.status(409).json({ success: false, message: 'Synchronize your account first' });
        const { patient_id: patientId, from, to } = parsed.data;
        const patient = await repository.findOwnedPatient(patientId, user.id);
        if (!patient) return res.status(404).json({ success: false, message: 'Patient not found' });
        const rows = await repository.recordedOutcomes(patientId, user.id, from, to);
        return res.set('Cache-Control', 'no-store').status(200).json({ success: true,
          data: { ...buildSummary(rows, from, to, patientId), patient_name: patient.display_name } });
      } catch (_) {
        return res.status(503).json({ success: false, message: 'Report service unavailable' });
      }
    },
  };
}
module.exports = { createReportController, buildSummary };
