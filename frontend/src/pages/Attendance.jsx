import React, { useEffect, useState, useCallback } from 'react';
import { LogIn, LogOut, Laptop, Plus, Download } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { initials } from '../components/Layout';

export default function Attendance() {
  const { isManagerOrAbove } = useAuth();
  const { showToast } = useToast();

  const [logs, setLogs] = useState([]);
  const [todayRecord, setTodayRecord] = useState(null);
  const [todayDate, setTodayDate] = useState('');
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [statusFilter, setStatusFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [manualOpen, setManualOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    employee_id: '',
    work_date: new Date().toISOString().slice(0, 10),
    check_in: '09:00',
    check_out: '17:30',
    status: 'present',
    notes: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(fromDate ? { from: fromDate } : {}),
        ...(toDate ? { to: toDate } : {}),
      });
      const [logsRes, todayRes] = await Promise.all([
        api.get(`/attendance?${qs.toString()}`),
        api.get('/attendance/today'),
      ]);
      setLogs(logsRes.data);
      setTodayRecord(todayRes.record);
      setTodayDate(todayRes.today);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, fromDate, toDate, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (isManagerOrAbove) {
      api.get('/employees/managers').then((res) => setEmployees(res.data)).catch(() => {});
    }
  }, [isManagerOrAbove]);

  const handleClockIn = async (mode) => {
    setBusy(true);
    try {
      await api.post('/attendance/check-in', { mode });
      showToast(`Checked in (${mode === 'remote' ? 'Remote' : 'Office'}).`);
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleClockOut = async () => {
    setBusy(true);
    try {
      await api.post('/attendance/check-out', {});
      showToast('Checked out successfully.');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleManualSave = async (e) => {
    e.preventDefault();
    try {
      await api.post('/attendance/record', manualForm);
      showToast('Attendance record saved.');
      setManualOpen(false);
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const checkedIn = Boolean(todayRecord?.check_in);
  const checkedOut = Boolean(todayRecord?.check_out);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Attendance</h1>
          <p className="page-subtitle">Daily check-ins, remote work logs, and shift hour tracking.</p>
        </div>
        <div className="header-actions">
          {isManagerOrAbove && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => api.download('/reports/export/attendance', 'peoplehub-attendance.csv')}
              >
                <Download size={16} /> Export CSV
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setManualOpen(true)}>
                <Plus size={16} /> Record Attendance
              </button>
            </>
          )}
        </div>
      </div>

      {/* Clock Banner */}
      <div className="clock-banner mb-5">
        <div>
          <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#a5b4fc', fontWeight: 700 }}>
            My Shift — {todayDate}
          </div>
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>
            {!checkedIn && 'Ready to start your workday'}
            {checkedIn && !checkedOut && `Active shift since ${todayRecord.check_in.slice(0, 5)}`}
            {checkedIn && checkedOut && `Completed: ${todayRecord.work_hours} hours`}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {!checkedIn && (
            <>
              <button type="button" className="btn btn-teal" disabled={busy} onClick={() => handleClockIn('present')}>
                <LogIn size={16} /> Clock In (Office)
              </button>
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => handleClockIn('remote')}>
                <Laptop size={16} /> Clock In (Remote)
              </button>
            </>
          )}
          {checkedIn && !checkedOut && (
            <button type="button" className="btn btn-danger" disabled={busy} onClick={handleClockOut}>
              <LogOut size={16} /> Clock Out
            </button>
          )}
          {checkedIn && checkedOut && <StatusBadge value={todayRecord.status} />}
        </div>
      </div>

      <div className="card">
        <div className="toolbar">
          <div className="card-title">Attendance Logs ({logs.length})</div>
          <div className="filter-row">
            <input type="date" className="input" style={{ width: 150 }} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
            <span style={{ color: 'var(--text-muted)' }}>to</span>
            <input type="date" className="input" style={{ width: 150 }} value={toDate} onChange={(e) => setToDate(e.target.value)} />
            <select className="select" style={{ width: 145 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All Statuses</option>
              <option value="present">Present</option>
              <option value="remote">Remote</option>
              <option value="late">Late</option>
              <option value="half_day">Half Day</option>
              <option value="absent">Absent</option>
              <option value="on_leave">On Leave</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="empty-state">
            <div className="spinner" />
            <p>Loading attendance logs...</p>
          </div>
        ) : logs.length === 0 ? (
          <div className="empty-state">No attendance records match the current filters.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Employee</th>
                  <th>Department</th>
                  <th>Check In Time</th>
                  <th>Check Out Time</th>
                  <th>Hours</th>
                  <th>Status</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((row) => (
                  <tr key={row.id}>
                    <td style={{ whiteSpace: 'nowrap', fontWeight: 500 }}>{row.work_date}</td>
                    <td>
                      <div className="user-cell">
                        <div className="avatar avatar-sm" style={{ background: row.avatar_color }}>
                          {initials(row.first_name, row.last_name)}
                        </div>
                        <div>
                          <div className="user-cell-name">{row.first_name} {row.last_name}</div>
                          <div className="user-cell-sub">{row.employee_code}</div>
                        </div>
                      </div>
                    </td>
                    <td>{row.department_name || '—'}</td>
                    <td>{row.check_in ? row.check_in.slice(0, 5) : '—'}</td>
                    <td>{row.check_out ? row.check_out.slice(0, 5) : '—'}</td>
                    <td><strong>{Number(row.work_hours || 0).toFixed(2)}h</strong></td>
                    <td><StatusBadge value={row.status} /></td>
                    <td style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>{row.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={manualOpen}
        title="Manual Attendance Entry"
        onClose={() => setManualOpen(false)}
        maxWidth={500}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setManualOpen(false)}>Cancel</button>
            <button type="submit" form="manual-att-form" className="btn btn-primary">Save Record</button>
          </>
        }
      >
        <form id="manual-att-form" onSubmit={handleManualSave} className="form-grid">
          <div className="form-group full">
            <label className="form-label">Employee *</label>
            <select className="select" value={manualForm.employee_id} onChange={(e) => setManualForm((p) => ({ ...p, employee_id: e.target.value }))} required>
              <option value="">Select employee...</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.first_name} {e.last_name} ({e.employee_code})</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Date *</label>
            <input type="date" className="input" value={manualForm.work_date} onChange={(e) => setManualForm((p) => ({ ...p, work_date: e.target.value }))} required />
          </div>
          <div className="form-group">
            <label className="form-label">Status *</label>
            <select className="select" value={manualForm.status} onChange={(e) => setManualForm((p) => ({ ...p, status: e.target.value }))}>
              <option value="present">Present</option>
              <option value="remote">Remote</option>
              <option value="late">Late</option>
              <option value="half_day">Half Day</option>
              <option value="absent">Absent</option>
              <option value="on_leave">On Leave</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Check In</label>
            <input type="time" className="input" value={manualForm.check_in} onChange={(e) => setManualForm((p) => ({ ...p, check_in: e.target.value }))} />
          </div>
          <div className="form-group">
            <label className="form-label">Check Out</label>
            <input type="time" className="input" value={manualForm.check_out} onChange={(e) => setManualForm((p) => ({ ...p, check_out: e.target.value }))} />
          </div>
          <div className="form-group full">
            <label className="form-label">Notes</label>
            <input className="input" value={manualForm.notes} onChange={(e) => setManualForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Optional note..." />
          </div>
        </form>
      </Modal>
    </div>
  );
}
