import React from 'react';

const STATUS_MAP = {
  active: 'badge-success',
  present: 'badge-success',
  approved: 'badge-success',
  remote: 'badge-teal',
  on_leave: 'badge-info',
  pending: 'badge-warning',
  late: 'badge-warning',
  half_day: 'badge-warning',
  inactive: 'badge-neutral',
  cancelled: 'badge-neutral',
  absent: 'badge-danger',
  rejected: 'badge-danger',
  terminated: 'badge-danger',
  admin: 'badge-primary',
  hr: 'badge-teal',
  manager: 'badge-info',
  employee: 'badge-neutral',
};

export default function StatusBadge({ value }) {
  const key = String(value || '').toLowerCase();
  const cls = STATUS_MAP[key] || 'badge-neutral';
  const label = key.replace(/_/g, ' ') || 'unknown';
  return <span className={`badge ${cls}`}>{label}</span>;
}
