import React, { useEffect, useState, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Mail, Phone, Building2, Calendar, MapPin, Shield, Save } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import StatusBadge from '../components/StatusBadge';
import { initials } from '../components/Layout';

export default function EmployeeProfile() {
  const { id } = useParams();
  const { user, isPrivileged } = useAuth();
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [contact, setContact] = useState({ phone: '', address: '', emergency_contact: '' });

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/employees/${id}`);
      setData(res);
      setContact({
        phone: res.employee.phone || '',
        address: res.employee.address || '',
        emergency_contact: res.employee.emergency_contact || '',
      });
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [id, showToast]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const canEditContact = user?.id === Number(id) || isPrivileged;

  const handleSaveContact = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put(`/employees/${id}`, contact);
      showToast('Contact information updated.');
      loadProfile();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="empty-state">
        <div className="spinner" />
        <p>Loading profile...</p>
      </div>
    );
  }

  if (!data?.employee) {
    return (
      <div className="card card-body empty-state">
        <p>Employee not found.</p>
        <Link to="/employees" className="btn btn-primary mt-4">Back to Directory</Link>
      </div>
    );
  }

  const { employee, recentAttendance, leaveHistory, leaveBalances, directReports } = data;

  return (
    <div>
      <Link to="/employees" className="btn btn-ghost btn-sm mb-4">
        <ArrowLeft size={16} /> Back to Employees
      </Link>

      {/* Profile Header Card */}
      <div className="card card-body mb-5">
        <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
          <div className="avatar avatar-xl" style={{ background: employee.avatar_color }}>
            {initials(employee.first_name, employee.last_name)}
          </div>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: 24, fontWeight: 800 }}>
                {employee.first_name} {employee.last_name}
              </h1>
              <StatusBadge value={employee.status} />
              <StatusBadge value={employee.role} />
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: 15, marginTop: 4 }}>
              {employee.job_title} · <span style={{ fontFamily: 'monospace' }}>{employee.employee_code}</span>
            </p>
            <div style={{ display: 'flex', gap: 18, marginTop: 12, flexWrap: 'wrap', color: 'var(--text-muted)', fontSize: 13 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Mail size={14} /> {employee.email}
              </span>
              {employee.phone && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Phone size={14} /> {employee.phone}
                </span>
              )}
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Building2 size={14} /> {employee.department_name || 'Unassigned'}
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Calendar size={14} /> Joined {employee.hire_date}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid-2-1">
        {/* Left Column */}
        <div style={{ display: 'grid', gap: 16 }}>
          <div className="card">
            <div className="card-header">
              <div className="card-title">Employment Details</div>
            </div>
            <div className="card-body">
              <div className="form-grid" style={{ gap: 16 }}>
                <div>
                  <div className="form-label">Department</div>
                  <div style={{ fontWeight: 600, marginTop: 2 }}>{employee.department_name || '—'}</div>
                </div>
                <div>
                  <div className="form-label">Reports To</div>
                  <div style={{ fontWeight: 600, marginTop: 2 }}>
                    {employee.manager_id ? (
                      <Link to={`/employees/${employee.manager_id}`} style={{ color: 'var(--primary)' }}>
                        {employee.manager_name}
                      </Link>
                    ) : 'Executive / Top Level'}
                  </div>
                </div>
                <div>
                  <div className="form-label">Employment Type</div>
                  <div style={{ fontWeight: 600, marginTop: 2, textTransform: 'capitalize' }}>
                    {String(employee.employment_type || '').replace('_', ' ')}
                  </div>
                </div>
                <div>
                  <div className="form-label">Access Level</div>
                  <div style={{ marginTop: 2, display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                    <Shield size={14} color="var(--primary)" /> {employee.role.toUpperCase()}
                  </div>
                </div>
                {employee.salary !== undefined && (
                  <div>
                    <div className="form-label">Annual Compensation</div>
                    <div style={{ fontWeight: 700, marginTop: 2, fontSize: 16 }}>
                      ${Number(employee.salary).toLocaleString()} / yr
                    </div>
                  </div>
                )}
                {employee.address && (
                  <div>
                    <div className="form-label">Location / Address</div>
                    <div style={{ marginTop: 2, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <MapPin size={14} color="var(--text-muted)" /> {employee.address}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {recentAttendance.length > 0 && (
            <div className="card">
              <div className="card-header">
                <div className="card-title">Recent Attendance</div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Check In</th>
                      <th>Check Out</th>
                      <th>Hours</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentAttendance.map((a) => (
                      <tr key={a.id}>
                        <td>{a.work_date}</td>
                        <td>{a.check_in ? a.check_in.slice(0, 5) : '—'}</td>
                        <td>{a.check_out ? a.check_out.slice(0, 5) : '—'}</td>
                        <td>{Number(a.work_hours || 0).toFixed(2)}h</td>
                        <td><StatusBadge value={a.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {leaveHistory.length > 0 && (
            <div className="card">
              <div className="card-header">
                <div className="card-title">Leave History</div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Dates</th>
                      <th>Days</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaveHistory.map((lr) => (
                      <tr key={lr.id}>
                        <td><strong>{lr.leave_type}</strong></td>
                        <td>{lr.start_date} → {lr.end_date}</td>
                        <td>{lr.total_days}</td>
                        <td><StatusBadge value={lr.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Right Column */}
        <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          {canEditContact && (
            <div className="card">
              <div className="card-header">
                <div className="card-title">Update Contact Details</div>
              </div>
              <form className="card-body" onSubmit={handleSaveContact} style={{ display: 'grid', gap: 12 }}>
                <div className="form-group">
                  <label className="form-label">Phone Number</label>
                  <input
                    className="input"
                    value={contact.phone}
                    onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Address</label>
                  <input
                    className="input"
                    value={contact.address}
                    onChange={(e) => setContact((c) => ({ ...c, address: e.target.value }))}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Emergency Contact</label>
                  <input
                    className="input"
                    value={contact.emergency_contact}
                    onChange={(e) => setContact((c) => ({ ...c, emergency_contact: e.target.value }))}
                  />
                </div>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  <Save size={15} /> {saving ? 'Saving...' : 'Save Contact Info'}
                </button>
              </form>
            </div>
          )}

          {leaveBalances.length > 0 && (
            <div className="card">
              <div className="card-header">
                <div className="card-title">Leave Balances ({new Date().getUTCFullYear()})</div>
              </div>
              <div className="card-body" style={{ display: 'grid', gap: 13 }}>
                {leaveBalances.map((lb) => {
                  const pct = lb.allocated_days > 0
                    ? Math.min(100, Math.round((lb.used_days / lb.allocated_days) * 100))
                    : 0;
                  return (
                    <div key={lb.code}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                        <strong>{lb.name}</strong>
                        <span style={{ color: 'var(--text-muted)' }}>
                          {lb.remaining_days} / {lb.allocated_days} left
                        </span>
                      </div>
                      <div className="progress">
                        <div className="progress-bar" style={{ width: `${pct}%`, background: lb.color }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {directReports.length > 0 && (
            <div className="card">
              <div className="card-header">
                <div className="card-title">Direct Reports ({directReports.length})</div>
              </div>
              <div className="card-body" style={{ display: 'grid', gap: 10 }}>
                {directReports.map((dr) => (
                  <Link key={dr.id} to={`/employees/${dr.id}`} className="user-cell">
                    <div className="avatar avatar-sm" style={{ background: dr.avatar_color }}>
                      {initials(dr.first_name, dr.last_name)}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div className="user-cell-name">{dr.first_name} {dr.last_name}</div>
                      <div className="user-cell-sub">{dr.job_title}</div>
                    </div>
                    <StatusBadge value={dr.status} />
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
