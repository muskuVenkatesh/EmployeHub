const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateBusinessDays, calculateWorkHours, isValidEmail, isValidDate } = require('../src/utils/dates');
const { escapeCsvCell, toCsv } = require('../src/utils/csv');

test('calculateBusinessDays excludes weekends', () => {
  // 2026-12-21 is Monday, 2026-12-27 is Sunday -> 5 working days
  assert.equal(calculateBusinessDays('2026-12-21', '2026-12-27'), 5);
  // Single weekday
  assert.equal(calculateBusinessDays('2026-12-24', '2026-12-24'), 1);
  // Weekend only
  assert.equal(calculateBusinessDays('2026-12-26', '2026-12-27'), 0);
  // Reversed range
  assert.equal(calculateBusinessDays('2026-12-25', '2026-12-20'), 0);
});

test('calculateWorkHours computes decimal hours accurately', () => {
  assert.equal(calculateWorkHours('09:00:00', '17:30:00'), 8.5);
  assert.equal(calculateWorkHours('09:15', '13:15'), 4);
  assert.equal(calculateWorkHours('17:00', '09:00'), 0);
  assert.equal(calculateWorkHours(null, '17:00'), 0);
});

test('validation helpers verify email and date formats', () => {
  assert.equal(isValidEmail('admin@peoplehub.io'), true);
  assert.equal(isValidEmail('not-an-email'), false);
  assert.equal(isValidDate('2026-12-24'), true);
  assert.equal(isValidDate('2026-02-30'), false);
  assert.equal(isValidDate('24-12-2026'), false);
});

test('CSV helper escapes commas, quotes, and formula injections', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell('Engineering, HQ'), '"Engineering, HQ"');
  assert.equal(escapeCsvCell('She said "hi"'), '"She said ""hi"""');
  const csv = toCsv(
    [{ key: 'name', label: 'Name' }, { key: 'dept', label: 'Dept' }],
    [{ name: 'Maya', dept: 'Engineering, HQ' }]
  );
  assert.equal(csv, 'Name,Dept\r\nMaya,"Engineering, HQ"');
});
