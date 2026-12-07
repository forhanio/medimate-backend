'use strict';
const { z } = require('zod');
const { monthPattern } = require('../services/crystal-adherence-export');
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => {
  const d = new Date(`${v}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0,10) === v;
}, 'Invalid calendar date');
const reportQuery = z.strictObject({
  patient_id: z.uuid(),
  from: date,
  to: date,
}).refine(v => v.from <= v.to, 'from must be on or before to')
  .refine(v => {
    const days = (Date.parse(`${v.to}T00:00:00Z`) - Date.parse(`${v.from}T00:00:00Z`)) / 86400000;
    return days <= 365;
  }, 'Maximum report range is 366 days');
const crystalReportQuery = z.strictObject({
  patient_id: z.uuid(),
  month: z.string().regex(monthPattern, 'Expected a calendar month in YYYY-MM format'),
});
module.exports = { reportQuery, crystalReportQuery };
