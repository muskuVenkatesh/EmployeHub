import React, { useEffect, useState, useCallback } from 'react';
import { Download } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { api } from '../api/client';
import { useToast } from '../components/Toast';

const PIE_COLORS = ['#4f46e5', '#0d9488', '#d97706', '#2563eb', '#db2777'];

export default function Reports() {
  const { showToast } = useToast();
  const [tab, setTab] = useState('headcount');
  const [headcount, setHeadcount] = useState(null);
  const [attendance, setAttendance] = useState([]);
  const [leaves, setLeaves] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const [hcRes, attRes, lvRes] = await Promise.all([
        api.get('/reports/headcount'),
        api.get('/reports/attendance'),
        api.get('/reports/leaves'),
      ]);
      setHeadcount(hcRes);
      setAttendance(attRes.data);
      setLeaves(lvRes);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const downloadCsv = async (type) => {
    try {
      await api.download(`/reports/export/${type}`, `peoplehub-${type}.csv`);
      showToast(`Exported ${type} report as CSV.`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  if (loading || !headcount || !leaves) {
    return (
      <div className="empty-state">
        <div className="spinner" />
        <p>Generating reports...</p>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Reports &amp; Analytics</h1>
          <p className="page-subtitle">Workforce headcount, payroll, attendance summaries, and leave utilization.</p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadCsv('employees')}>
            <Download size={14} /> Employees CSV
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadCsv('attendance')}>
            <Download size={14} /> Attendance CSV
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadCsv('leaves')}>
            <Download size={14} /> Leaves CSV
          </button>
        </div>
      </div>

      <div className="tabs mb-5">
        <button type="button" className={`tab-btn ${tab === 'headcount' ? 'active' : ''}`} onClick={() => setTab('headcount')}>
          Headcount &amp; Payroll
        </button>
        <button type="button" className={`tab-btn ${tab === 'attendance' ? 'active' : ''}`} onClick={() => setTab('attendance')}>
          Attendance Summary
        </button>
        <button type="button" className={`tab-btn ${tab === 'leaves' ? 'active' : ''}`} onClick={() => setTab('leaves')}>
          Leave Utilization
        </button>
      </div>

      {tab === 'headcount' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div className="grid-2">
            <div className="card">
              <div className="card-header"><div className="card-title">Headcount by Department</div></div>
              <div className="card-body" style={{ height: 280 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={headcount.departments}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="code" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="total_employees" name="Employees" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card">
              <div className="card-header"><div className="card-title">Access Role Distribution</div></div>
              <div className="card-body" style={{ height: 280 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={headcount.roleBreakdown}
                      dataKey="count"
                      nameKey="role"
                      cx="50%"
                      cy="50%"
                      outerRadius={90}
                      label
                    >
                      {headcount.roleBreakdown.map((entry, idx) => (
                        <Cell key={entry.role} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header"><div className="card-title">Department Breakdown</div></div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Department</th>
                    <th>Lead</th>
                    <th>Total</th>
                    <th>Active</th>
                    <th>On Leave</th>
                    <th>Full Time</th>
                    {headcount.includePayroll && <th>Total Payroll</th>}
                    {headcount.includePayroll && <th>Avg Salary</th>}
                  </tr>
                </thead>
                <tbody>
                  {headcount.departments.map((d) => (
                    <tr key={d.id}>
                      <td><strong>{d.name}</strong> <span className="badge badge-neutral" style={{ marginLeft: 4 }}>{d.code}</span></td>
                      <td>{d.manager_name || '—'}</td>
                      <td><strong>{d.total_employees}</strong></td>
                      <td>{d.active_count}</td>
                      <td>{d.on_leave_count}</td>
                      <td>{d.full_time_count}</td>
                      {headcount.includePayroll && <td><strong>${Number(d.total_payroll || 0).toLocaleString()}</strong></td>}
                      {headcount.includePayroll && <td>${Number(d.avg_salary || 0).toLocaleString()}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'attendance' && (
        <div className="card">
          <div className="card-header"><div className="card-title">Employee Attendance Summary</div></div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Department</th>
                  <th>Present</th>
                  <th>Remote</th>
                  <th>Late</th>
                  <th>Half Day</th>
                  <th>Absent</th>
                  <th>On Leave</th>
                  <th>Total Hours</th>
                </tr>
              </thead>
              <tbody>
                {attendance.map((r) => (
                  <tr key={r.employee_id}>
                    <td>
                      <div className="user-cell-name">{r.employee_name}</div>
                      <div className="user-cell-sub">{r.employee_code}</div>
                    </td>
                    <td>{r.department_name || '—'}</td>
                    <td>{r.present_days}</td>
                    <td>{r.remote_days}</td>
                    <td>{r.late_days}</td>
                    <td>{r.half_days}</td>
                    <td style={{ color: Number(r.absent_days) > 0 ? 'var(--danger)' : undefined }}>{r.absent_days}</td>
                    <td>{r.leave_days}</td>
                    <td><strong>{Number(r.total_hours || 0).toFixed(2)}h</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'leaves' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div className="card">
            <div className="card-header"><div className="card-title">Approved Leave Days by Type ({leaves.year})</div></div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Leave Type</th>
                    <th>Total Requests</th>
                    <th>Approved</th>
                    <th>Pending</th>
                    <th>Rejected</th>
                    <th>Approved Days</th>
                  </tr>
                </thead>
                <tbody>
                  {leaves.byType.map((lt) => (
                    <tr key={lt.code}>
                      <td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 600 }}>
                          <span style={{ width: 9, height: 9, borderRadius: '50%', background: lt.color }} />
                          {lt.name}
                        </span>
                      </td>
                      <td>{lt.total_requests}</td>
                      <td>{lt.approved_requests}</td>
                      <td>{lt.pending_requests}</td>
                      <td>{lt.rejected_requests}</td>
                      <td><strong>{lt.total_days_approved}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="card-header"><div className="card-title">Employee Leave Balance Overview ({leaves.year})</div></div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Department</th>
                    <th>Total Allocated</th>
                    <th>Used</th>
                    <th>Remaining</th>
                  </tr>
                </thead>
                <tbody>
                  {leaves.byEmployee.map((e) => (
                    <tr key={e.employee_code}>
                      <td>
                        <div className="user-cell-name">{e.employee_name}</div>
                        <div className="user-cell-sub">{e.employee_code}</div>
                      </td>
                      <td>{e.department_name || '—'}</td>
                      <td>{e.total_allocated}</td>
                      <td>{e.total_used}</td>
                      <td><strong>{e.total_remaining}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
