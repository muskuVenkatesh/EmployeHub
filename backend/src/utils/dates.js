/**
 * Calculates weekdays (Mon-Fri) between two YYYY-MM-DD dates inclusive.
 */
function calculateBusinessDays(startDate, endDate) {
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return 0;
  }
  let count = 0;
  const cursor = new Date(start);
  while (cursor <= end) {
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) count += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return count;
}

/**
 * Calculates hours between two HH:MM(:SS) strings.
 */
function calculateWorkHours(checkIn, checkOut) {
  if (!checkIn || !checkOut) return 0;
  const [inH, inM] = checkIn.split(':').map(Number);
  const [outH, outM] = checkOut.split(':').map(Number);
  const diffMin = (outH * 60 + outM) - (inH * 60 + inM);
  if (diffMin <= 0) return 0;
  return Number((diffMin / 60).toFixed(2));
}

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function isValidDate(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const d = new Date(`${dateStr}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === dateStr;
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function currentTimeSql() {
  return new Date().toISOString().slice(11, 19);
}

module.exports = {
  calculateBusinessDays,
  calculateWorkHours,
  isValidEmail,
  isValidDate,
  todayIso,
  currentTimeSql,
};
