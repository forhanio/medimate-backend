'use strict';

const fieldNames = ['ReportMonth', 'OutcomeDate', 'Taken', 'Missed', 'Skipped'];
const byId = id => document.getElementById(id);
const input = byId('report');
let selection = 0;

function parseReport(xml) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Invalid dataset');
  const parsed = new DOMParser().parseFromString(xml, 'application/xml');
  const dataset = parsed.documentElement;
  if (dataset.localName !== 'MediMateAdherence' || dataset.namespaceURI) {
    throw new Error('Invalid dataset');
  }
  const rows = [...dataset.children];
  if (rows.length < 28 || rows.length > 31) throw new Error('Invalid calendar range');
  const values = rows.map(row => {
    const fields = [...row.children];
    if (row.localName !== 'DailyAdherence' || row.namespaceURI ||
        fields.length !== fieldNames.length ||
        fields.some((field, index) => field.localName !== fieldNames[index] || field.namespaceURI || field.children.length)) {
      throw new Error('Invalid fields');
    }
    const [month, date, ...counts] = fields.map(field => field.textContent.trim());
    if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month) ||
        counts.some(count => !/^\d{1,10}$/.test(count) || Number(count) > 2147483647)) {
      throw new Error('Invalid values');
    }
    return { month, date, counts: counts.map(Number) };
  });
  const month = values[0].month;
  const [year, number] = month.split('-').map(Number);
  const days = new Date(Date.UTC(year, number, 0)).getUTCDate();
  if (values.length !== days || values.some(({ month: candidate, date }, index) =>
    candidate !== month || date !== `${month}-${String(index + 1).padStart(2, '0')}`
  )) {
    throw new Error('Invalid daily date range');
  }
  return { month, values };
}

function showReport(report) {
  const totals = [0, 0, 0];
  const table = document.createDocumentFragment();
  for (const { date, counts } of report.values) {
    const row = document.createElement('tr');
    for (const [index, count] of counts.entries()) totals[index] += count;
    for (const value of [date, ...counts]) {
      const cell = document.createElement('td');
      cell.className = typeof value === 'number' ? 'px-4 py-2 text-right tabular-nums' : 'px-4 py-2';
      cell.textContent = String(value);
      row.append(cell);
    }
    table.append(row);
  }
  const [taken, missed, skipped] = totals;
  byId('month').textContent = report.month;
  byId('taken').textContent = String(taken);
  byId('missed').textContent = String(missed);
  byId('skipped').textContent = String(skipped);
  byId('share').textContent = taken + missed ? `${(taken * 100 / (taken + missed)).toFixed(1)}%` : 'No data';
  byId('days').replaceChildren(table);
  byId('results').hidden = false;
}

input.addEventListener('change', async () => {
  const currentSelection = ++selection;
  const file = input.files[0];
  byId('results').hidden = true;
  if (!file) {
    byId('status').textContent = 'The selected file is read on this device.';
    return;
  }
  try {
    if (file.size > 256 * 1024) throw new Error('File too large');
    const report = parseReport(await file.text());
    if (currentSelection !== selection) return;
    showReport(report);
    byId('status').textContent = `Loaded ${report.values.length} daily rows.`;
  } catch {
    if (currentSelection === selection) {
      byId('status').textContent = 'Select a valid monthly MediMate XML export under 256 KiB.';
    }
  }
});
