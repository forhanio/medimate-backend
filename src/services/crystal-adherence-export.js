'use strict';

const dayMs = 86400000;
const monthPattern = /^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/;

function monthRange(month) {
  if (!monthPattern.test(month)) throw new TypeError('Invalid calendar month');
  const [year, number] = month.split('-').map(Number);
  return {
    from: `${month}-01`,
    to: new Date(Date.UTC(year, number, 1) - dayMs).toISOString().slice(0, 10),
  };
}

function crystalAdherenceXml(month, daily) {
  const { from, to } = monthRange(month);
  const rows = new Map(daily.map(row => [row.day, row]));
  const lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<MediMateAdherence>'];
  for (let instant = Date.parse(from); instant <= Date.parse(to); instant += dayMs) {
    const day = new Date(instant).toISOString().slice(0, 10);
    const { taken = 0, missed = 0, skipped = 0 } = rows.get(day) ?? {};
    if (![taken, missed, skipped].every(count =>
      Number.isInteger(count) && count >= 0 && count <= 2147483647
    )) {
      throw new TypeError('Invalid daily outcome count');
    }
    lines.push(
      '  <DailyAdherence>',
      `    <ReportMonth>${month}</ReportMonth>`,
      `    <OutcomeDate>${day}</OutcomeDate>`,
      `    <Taken>${taken}</Taken>`,
      `    <Missed>${missed}</Missed>`,
      `    <Skipped>${skipped}</Skipped>`,
      '  </DailyAdherence>'
    );
  }
  lines.push('</MediMateAdherence>', '');
  return lines.join('\n');
}

module.exports = { monthRange, monthPattern, crystalAdherenceXml };
