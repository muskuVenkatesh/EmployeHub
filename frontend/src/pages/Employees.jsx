import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Eye, Pencil, UserX, Download } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { initials } from '../components/Layout';

const EMPTY_FORM = {
  first_name: '',
  last_name: '',
  email: '',
  password: '',
  role: 'employee',
  phone: '',
  job_title: '',
  department_id: '',
  manager_id: '',
  employment_type: 'full_time',
  status: 'active',
  salary: '',
  hire_date: new Date().toISOString().slice(0, 10),
  address: '',
  emergency_contact: '',
};

export default function Employees() {
  const { isPrivileged, isAdmin, isManagerOrAbove } = useAuth();
  const { showToast } = useToast();

  const [employees, setEmployees] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [managers, setManagers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadMeta = useCallback(async () => {
    try {
      const [deptRes, mgrRes] = await Promise.all([
        api.get('/departments'),
        api.get('/employees/managers'),
      ]);
      setDepartments(deptRes.data);
      setManagers(mgrRes.data);
    } catch {
      // handled gracefully
    }
  }, []);

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: '15',
        ...(search ? { search } : {}),
        ...(departmentId ? { departmentId } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
      });
      const res = await api.get(`/employees?${qs.toString()}`);
      setEmployees(res.data);
      setPagination(res.pagination);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [page, search, departmentId, statusFilter, showToast]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    const t = setTimeout(loadEmployees, 220);
    return () => clearTimeout(t);
  }, [loadEmployees]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (emp) => {
    setEditing(emp);
    setForm({
      first_name: emp.first_name || '',
      last_name: emp.last_name || '',
      email: emp.email || '',
      password: '',
      role: emp.role || 'employee',
      phone: emp.phone || '',
      job_title: emp.job_title || '',
      department_id: emp.department_id || '',
      manager_id: emp.manager_id || '',
      employment_type: emp.employment_type || 'full_time',
      status: emp.status || 'active',
      salary: emp.salary ?? '',
      hire_date: emp.hire_date || new Date().toISOString().slice(0, 10),
      address: emp.address || '',
      emergency_contact: emp.emergency_contact || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        const payload = { ...form };
        if (payload.password) payload.new_password = payload.password;
        delete payload.password;
        await api.put(`/employees/${editing.id}`, payload);
        showToast('Employee updated successfully.');
      } else {
        await api.post('/employees', form);
        showToast('New employee added to PeopleHub.');
      }
      setModalOpen(false);
      loadEmployees();
      loadMeta();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async (emp) => {
    if (!window.confirm(`Deactivate ${emp.first_name} ${emp.last_name}?`)) return;
    try {
      await api.delete(`/employees/${emp.id}`);
      showToast(`${emp.first_name} ${emp.last_name} deactivated.`);
      loadEmployees();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleExport = async () => {
    try {
      await api.download('/reports/export/employees', 'peoplehub-employees.csv');
      showToast('Employee CSV downloaded.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const field = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Employee Directory</h1>
          <p className="page-subtitle">
            {pagination.total} employee record(s) across {departments.length} departments
          </p>
        </div>
        <div className="header-actions">
          {isManagerOrAbove && (
            <button type="button" className="btn btn-secondary" onClick={handleExport}>
              <Download size={16} />
              Export CSV
            </button>
          )}
          {isPrivileged && (
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Plus size={16} />
              Add Employee
            </button>
          )}
        </div>
      </div>

      <div className="card">
        <div className="toolbar">
          <div className="search-box">
            <Search size={16} />
            <input
              type="text"
              className="input"
              placeholder="Search name, email, code, or title..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="filter-row">
            <select
              className="select"
              style={{ width: 175 }}
              value={departmentId}
              onChange={(e) => {
                setDepartmentId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            <select
              className="select"
              style={{ width: 145 }}
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="on_leave">On Leave</option>
              <option value="inactive">Inactive</option>
              <option value="terminated">Terminated</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="empty-state">
            <div className="spinner" />
            <p>Loading employees...</p>
          </div>
        ) : employees.length === 0 ? (
          <div className="empty-state">No employees matched your filters.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Code</th>
                  <th>Department</th>
                  <th>Role</th>
                  <th>Status</th>
                  {isPrivileged && <th>Salary</th>}
                  <th>Hire Date</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {employees.map((emp) => (
                  <tr key={emp.id}>
                    <td>
                      <Link to={`/employees/${emp.id}`} className="user-cell">
                        <div className="avatar" style={{ background: emp.avatar_color }}>
                          {initials(emp.first_name, emp.last_name)}
                        </div>
                        <div>
                          <div className="user-cell-name">{emp.first_name} {emp.last_name}</div>
                          <div className="user-cell-sub">{emp.job_title} · {emp.email}</div>
                        </div>
                      </Link>
                    </td>
                    <td style={{ fontFamily: 'monospace', fontSize: 12.5 }}>{emp.employee_code}</td>
                    <td>{emp.department_name || '—'}</td>
                    <td><StatusBadge value={emp.role} /></td>
                    <td><StatusBadge value={emp.status} /></td>
                    {isPrivileged && (
                      <td style={{ fontWeight: 600 }}>
                        ${Number(emp.salary || 0).toLocaleString()}
                      </td>
                    )}
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>{emp.hire_date}</td>
                    <td>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
                        <Link to={`/employees/${emp.id}`} className="btn btn-ghost btn-sm" title="View Profile">
                          <Eye size={15} />
                        </Link>
                        {isPrivileged && (
                          <>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              title="Edit Employee"
                              onClick={() => openEdit(emp)}
                            >
                              <Pencil size={15} />
                            </button>
                            {emp.status !== 'inactive' && (
                              <button
                                type="button"
                                className="btn btn-ghost-danger btn-sm"
                                title="Deactivate"
                                onClick={() => handleDeactivate(emp)}
                              >
                                <UserX size={15} />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pagination.totalPages > 1 && (
          <div className="toolbar" style={{ borderTop: '1px solid var(--border)', borderBottom: 'none' }}>
            <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>
              Page {pagination.page} of {pagination.totalPages}
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        title={editing ? `Edit ${editing.first_name} ${editing.last_name}` : 'Add New Employee'}
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" form="employee-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Employee'}
            </button>
          </>
        }
      >
        <form id="employee-form" onSubmit={handleSave} className="form-grid">
          <div className="form-group">
            <label className="form-label">First Name *</label>
            <input className="input" value={form.first_name} onChange={(e) => field('first_name', e.target.value)} required />
          </div>
          <div className="form-group">
            <label className="form-label">Last Name *</label>
            <input className="input" value={form.last_name} onChange={(e) => field('last_name', e.target.value)} required />
          </div>
          <div className="form-group">
            <label className="form-label">Work Email *</label>
            <input type="email" className="input" value={form.email} onChange={(e) => field('email', e.target.value)} required />
          </div>
          <div className="form-group">
            <label className="form-label">{editing ? 'Reset Password (optional)' : 'Initial Password (min 8 chars)'}</label>
            <input
              type="password"
              className="input"
              placeholder={editing ? 'Leave blank to keep' : 'Defaults to Welcome@123'}
              value={form.password}
              onChange={(e) => field('password', e.target.value)}
            />
          </div>
          <div className="form-group">
            <label className="form-label">Job Title *</label>
            <input className="input" value={form.job_title} onChange={(e) => field('job_title', e.target.value)} required />
          </div>
          <div className="form-group">
            <label className="form-label">Phone</label>
            <input className="input" value={form.phone} onChange={(e) => field('phone', e.target.value)} placeholder="+1-415-555-0100" />
          </div>
          <div className="form-group">
            <label className="form-label">Department</label>
            <select className="select" value={form.department_id} onChange={(e) => field('department_id', e.target.value)}>
              <option value="">Unassigned</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Reports To</label>
            <select className="select" value={form.manager_id} onChange={(e) => field('manager_id', e.target.value)}>
              <option value="">No Manager</option>
              {managers
                .filter((m) => !editing || m.id !== editing.id)
                .map((m) => (
                  <option key={m.id} value={m.id}>{m.first_name} {m.last_name} ({m.job_title})</option>
                ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Access Role</label>
            <select className="select" value={form.role} onChange={(e) => field('role', e.target.value)}>
              <option value="employee">Employee</option>
              <option value="manager">Manager</option>
              <option value="hr">HR</option>
              {isAdmin && <option value="admin">Admin</option>}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Employment Type</label>
            <select className="select" value={form.employment_type} onChange={(e) => field('employment_type', e.target.value)}>
              <option value="full_time">Full Time</option>
              <option value="part_time">Part Time</option>
              <option value="contract">Contract</option>
              <option value="intern">Intern</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Status</label>
            <select className="select" value={form.status} onChange={(e) => field('status', e.target.value)}>
              <option value="active">Active</option>
              <option value="on_leave">On Leave</option>
              <option value="inactive">Inactive</option>
              <option value="terminated">Terminated</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Annual Salary (USD)</label>
            <input type="number" min="0" step="500" className="input" value={form.salary} onChange={(e) => field('salary', e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Hire Date *</label>
            <input type="date" className="input" value={form.hire_date} onChange={(e) => field('hire_date', e.target.value)} required />
          </div>
          <div className="form-group">
            <label className="form-label">Emergency Contact</label>
            <input className="input" value={form.emergency_contact} onChange={(e) => field('emergency_contact', e.target.value)} />
          </div>
          <div className="form-group full">
            <label className="form-label">Address</label>
            <input className="input" value={form.address} onChange={(e) => field('address', e.target.value)} />
          </div>
        </form>
      </Modal>
    </div>
  );
}
