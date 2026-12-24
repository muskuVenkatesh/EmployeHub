import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  UserCheck,
  CalendarClock,
  Building2,
  LogIn,
  LogOut,
  ArrowRight,
  Laptop,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  AreaChart,
  Area,
} from 'recharts';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import { initials } from '../components/Layout';

export default function Dashboard() {
  const { user, isManagerOrAbove } = useAuth();
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [clockBusy, setClockBusy] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await api.get('/dashboard');
      setData(res);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleClockIn = async (mode = 'present') => {
    setClockBusy(true);
    try {
      await api.post('/attendance/check-in', { mode });
      showToast(mode === 'remote' ? 'Checked in (Remote).' : 'Checked in for today.');
      loadDashboard();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setClockBusy(false);
    }
  };

  const handleClockOut = async () => {
    setClockBusy(true);
    try {
      await api.post('/attendance/check-out', {});
      showToast('Checked out. Great work today!');
      loadDashboard();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setClockBusy(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="empty-state">
        <div className="spinner" />
        <p>Loading dashboard...</p>
      </div>
    );
  }

  const { kpis, departmentDistribution, attendanceTrend, recentPendingLeaves, recentHires, myAttendanceToday, myLeaveBalances } = data;
  const checkedIn = Boolean(myAttendanceToday?.check_in);
  const checkedOut = Boolean(myAttendanceToday?.check_out);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Welcome back, {user?.first_name}</h1>
          <p className="page-subtitle">
            Here is your workforce snapshot for {data.today}.
          </p>
        </div>
        <div className="header-actions">
          <Link to="/leaves" className="btn btn-secondary">
            <CalendarClock size={16} />
            Request Leave
          </Link>
          {isManagerOrAbove && (
            <Link to="/reports" className="btn btn-primary">
              View Reports
              <ArrowRight size={15} />
            </Link>
          )}
        </div>
      </div>

      {/* Quick Clock-In / Clock-Out Banner */}
      <div className="clock-banner mb-5">
        <div>
          <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#a5b4fc', fontWeight: 700 }}>
            Today&apos;s Attendance
          </div>
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>
            {!checkedIn && 'You have not checked in yet.'}
            {checkedIn && !checkedOut && `Checked in at ${myAttendanceToday.check_in.slice(0, 5)} (${myAttendanceToday.status.replace('_', ' ')})`}
            {checkedIn && checkedOut && `Shift complete: ${myAttendanceToday.work_hours} hrs logged`}
          </div>
          <div style={{ fontSize: 12.5, color: '#cbd5e1', marginTop: 4 }}>
            {checkedIn && checkedOut
              ? `In ${myAttendanceToday.check_in.slice(0, 5)} · Out ${myAttendanceToday.check_out.slice(0, 5)}`
              : 'Track your daily check-in and check-out directly from your dashboard.'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {!checkedIn && (
            <>
              <button
                type="button"
                className="btn btn-teal"
                disabled={clockBusy}
                onClick={() => handleClockIn('present')}
              >
                <LogIn size={16} />
                Clock In (Office)
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={clockBusy}
                onClick={() => handleClockIn('remote')}
              >
                <Laptop size={16} />
                Clock In (Remote)
              </button>
            </>
          )}
          {checkedIn && !checkedOut && (
            <button
              type="button"
              className="btn btn-danger"
              disabled={clockBusy}
              onClick={handleClockOut}
            >
              <LogOut size={16} />
              Clock Out
            </button>
          )}
          {checkedIn && checkedOut && <StatusBadge value="present" />}
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid-4">
        <StatCard
          label="Total Employees"
          value={kpis.totalEmployees}
          hint={`${kpis.activeEmployees} active · ${kpis.onLeaveEmployees} on leave`}
          icon={Users}
          iconBg="#eef2ff"
          iconColor="#4f46e5"
        />
        <StatCard
          label="Present Today"
          value={kpis.presentToday}
          hint={`${kpis.remoteToday} remote · ${kpis.lateToday} late`}
          icon={UserCheck}
          iconBg="#f0fdf4"
          iconColor="#16a34a"
        />
        <StatCard
          label="Pending Leaves"
          value={kpis.pendingLeaves}
          hint={isManagerOrAbove ? 'Awaiting team review' : 'Your pending requests'}
          icon={CalendarClock}
          iconBg="#fffbeb"
          iconColor="#d97706"
        />
        <StatCard
          label="Departments"
          value={kpis.totalDepartments}
          hint="Active organizational units"
          icon={Building2}
          iconBg="#f0fdfa"
          iconColor="#0d9488"
        />
      </div>

      {/* Charts */}
      <div className="grid-2-1 mt-5">
        <div className="card">
          <div className="card-header">
            <div className="card-title">7-Day Attendance Trend</div>
            <Link to="/attendance" className="btn btn-ghost btn-sm">Details</Link>
          </div>
          <div className="card-body" style={{ height: 280 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={attendanceTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="work_date" tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => v.slice(5)} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} allowDecimals={false} />
                <Tooltip />
                <Area type="monotone" dataKey="present" name="Present / Remote" stackId="1" stroke="#4f46e5" fill="#c7d2fe" />
                <Area type="monotone" dataKey="late" name="Late" stackId="1" stroke="#d97706" fill="#fde68a" />
                <Area type="monotone" dataKey="on_leave" name="On Leave" stackId="1" stroke="#0d9488" fill="#99f6e4" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div className="card-title">Headcount by Department</div>
            <Link to="/departments" className="btn btn-ghost btn-sm">View all</Link>
          </div>
          <div className="card-body" style={{ height: 280 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={departmentDistribution} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis dataKey="code" type="category" width={42} tick={{ fontSize: 11, fill: '#334155', fontWeight: 600 }} />
                <Tooltip formatter={(val) => [`${val} employees`, 'Headcount']} />
                <Bar dataKey="headcount" fill="#4f46e5" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Panels */}
      <div className="grid-2 mt-5">
        <div className="card">
          <div className="card-header">
            <div className="card-title">Pending Leave Requests</div>
            <Link to="/leaves" className="btn btn-ghost btn-sm">Manage</Link>
          </div>
          {recentPendingLeaves.length === 0 ? (
            <div className="empty-state">No pending leave requests.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Type</th>
                    <th>Dates</th>
                    <th>Days</th>
                  </tr>
                </thead>
                <tbody>
                  {recentPendingLeaves.map((lr) => (
                    <tr key={lr.id}>
                      <td>
                        <div className="user-cell">
                          <div className="avatar avatar-sm" style={{ background: lr.avatar_color }}>
                            {initials(lr.first_name, lr.last_name)}
                          </div>
                          <div>
                            <div className="user-cell-name">{lr.first_name} {lr.last_name}</div>
                            <div className="user-cell-sub">{lr.department_name || '—'}</div>
                          </div>
                        </div>
                      </td>
                      <td>{lr.leave_type}</td>
                      <td style={{ whiteSpace: 'nowrap', fontSize: 12.5 }}>
                        {lr.start_date} → {lr.end_date}
                      </td>
                      <td><strong>{lr.total_days}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div className="card-title">{isManagerOrAbove ? 'Recent Hires' : 'My Leave Balances'}</div>
            <Link to={isManagerOrAbove ? '/employees' : '/leaves'} className="btn btn-ghost btn-sm">
              View all
            </Link>
          </div>
          {isManagerOrAbove ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Department</th>
                    <th>Hire Date</th>
                  </tr>
                </thead>
                <tbody>
                  {recentHires.map((emp) => (
                    <tr key={emp.id}>
                      <td>
                        <Link to={`/employees/${emp.id}`} className="user-cell">
                          <div className="avatar avatar-sm" style={{ background: emp.avatar_color }}>
                            {initials(emp.first_name, emp.last_name)}
                          </div>
                          <div>
                            <div className="user-cell-name">{emp.first_name} {emp.last_name}</div>
                            <div className="user-cell-sub">{emp.job_title}</div>
                          </div>
                        </Link>
                      </td>
                      <td>{emp.department_name || '—'}</td>
                      <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>{emp.hire_date}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="card-body" style={{ display: 'grid', gap: 14 }}>
              {myLeaveBalances.map((lb) => {
                const pct = lb.allocated_days > 0
                  ? Math.min(100, Math.round((lb.used_days / lb.allocated_days) * 100))
                  : 0;
                return (
                  <div key={lb.code}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                      <strong>{lb.name}</strong>
                      <span style={{ color: 'var(--text-muted)' }}>
                        <strong>{lb.remaining_days}</strong> / {lb.allocated_days} days left
                      </span>
                    </div>
                    <div className="progress">
                      <div className="progress-bar" style={{ width: `${pct}%`, background: lb.color }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
