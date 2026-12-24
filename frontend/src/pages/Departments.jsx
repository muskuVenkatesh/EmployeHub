import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Pencil, Trash2, Users, MapPin, DollarSign } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import Modal from '../components/Modal';

const EMPTY_DEPT = { name: '', code: '', description: '', budget: '', location: '', manager_id: '' };

export default function Departments() {
  const { isPrivileged, isAdmin } = useAuth();
  const { showToast } = useToast();
  const [departments, setDepartments] = useState([]);
  const [managers, setManagers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_DEPT);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [deptRes, mgrRes] = await Promise.all([
        api.get('/departments'),
        api.get('/employees/managers'),
      ]);
      setDepartments(deptRes.data);
      setManagers(mgrRes.data);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_DEPT);
    setModalOpen(true);
  };

  const openEdit = (dept) => {
    setEditing(dept);
    setForm({
      name: dept.name || '',
      code: dept.code || '',
      description: dept.description || '',
      budget: dept.budget ?? '',
      location: dept.location || '',
      manager_id: dept.manager_id || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await api.put(`/departments/${editing.id}`, form);
        showToast('Department updated.');
      } else {
        await api.post('/departments', form);
        showToast('Department created.');
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (dept) => {
    if (!window.confirm(`Delete department "${dept.name}"? Employees will be unassigned.`)) return;
    try {
      await api.delete(`/departments/${dept.id}`);
      showToast('Department deleted.');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Departments</h1>
          <p className="page-subtitle">Organize teams, assign leads, and track departmental budgets.</p>
        </div>
        {isPrivileged && (
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} /> Add Department
          </button>
        )}
      </div>

      {loading ? (
        <div className="empty-state">
          <div className="spinner" />
          <p>Loading departments...</p>
        </div>
      ) : (
        <div className="grid-3">
          {departments.map((d) => (
            <div key={d.id} className="card" style={{ display: 'flex', flexDirection: 'column' }}>
              <div className="card-body" style={{ flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div>
                    <span className="badge badge-primary" style={{ marginBottom: 8 }}>{d.code}</span>
                    <h3 style={{ fontSize: 18, fontWeight: 700 }}>{d.name}</h3>
                  </div>
                  {isPrivileged && (
                    <div style={{ display: 'flex', gap: 2 }}>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(d)} title="Edit">
                        <Pencil size={14} />
                      </button>
                      {isAdmin && (
                        <button type="button" className="btn btn-ghost-danger btn-sm" onClick={() => handleDelete(d)} title="Delete">
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 8, minHeight: 38 }}>
                  {d.description || 'No description provided.'}
                </p>

                <div style={{ display: 'grid', gap: 8, marginTop: 16, fontSize: 13, color: 'var(--text-secondary)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Users size={15} color="var(--primary)" />
                    <span><strong>{d.employee_count}</strong> team member(s)</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <MapPin size={15} color="var(--teal)" />
                    <span>{d.location || 'Remote / Global'}</span>
                  </div>
                  {isPrivileged && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <DollarSign size={15} color="var(--success)" />
                      <span>Annual Budget: <strong>${Number(d.budget || 0).toLocaleString()}</strong></span>
                    </div>
                  )}
                </div>
              </div>

              <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border)', background: 'var(--surface-alt)', fontSize: 12.5 }}>
                <span style={{ color: 'var(--text-muted)' }}>Lead: </span>
                <strong>{d.manager_name || 'Unassigned'}</strong>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? `Edit ${editing.name}` : 'Create Department'}
        onClose={() => setModalOpen(false)}
        maxWidth={520}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" form="dept-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Department'}
            </button>
          </>
        }
      >
        <form id="dept-form" onSubmit={handleSave} className="form-grid">
          <div className="form-group">
            <label className="form-label">Department Name *</label>
            <input className="input" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} required />
          </div>
          <div className="form-group">
            <label className="form-label">Code *</label>
            <input className="input" placeholder="e.g. ENG" value={form.code} onChange={(e) => setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))} required />
          </div>
          <div className="form-group">
            <label className="form-label">Location</label>
            <input className="input" placeholder="San Francisco, HQ" value={form.location} onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))} />
          </div>
          <div className="form-group">
            <label className="form-label">Annual Budget (USD)</label>
            <input type="number" min="0" step="1000" className="input" value={form.budget} onChange={(e) => setForm((p) => ({ ...p, budget: e.target.value }))} />
          </div>
          <div className="form-group full">
            <label className="form-label">Department Lead / Manager</label>
            <select className="select" value={form.manager_id} onChange={(e) => setForm((p) => ({ ...p, manager_id: e.target.value }))}>
              <option value="">Unassigned</option>
              {managers.map((m) => (
                <option key={m.id} value={m.id}>{m.first_name} {m.last_name} ({m.job_title})</option>
              ))}
            </select>
          </div>
          <div className="form-group full">
            <label className="form-label">Description</label>
            <textarea className="textarea" value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />
          </div>
        </form>
      </Modal>
    </div>
  );
}
