import React from 'react';

export default function StatCard({ label, value, hint, icon: Icon, iconBg = '#eef2ff', iconColor = '#4f46e5' }) {
  return (
    <div className="stat-card">
      <div>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
        {hint && <div className="stat-hint">{hint}</div>}
      </div>
      {Icon && (
        <div className="stat-icon" style={{ background: iconBg, color: iconColor }}>
          <Icon size={21} />
        </div>
      )}
    </div>
  );
}
