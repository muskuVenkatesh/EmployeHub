import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Check, X, Ban, Download } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { initials } from '../components/Layout';

export default function Leaves() {
  const { user, isManagerOrAbove, isPrivileged } = useAuth();
  const { showToast } = useToast();

  const [requests, setRequests] = useState([]);
  const [balances, setBalances] = useState([]);
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [scope, setScope] = useState(isManagerOrAbove ? 'all' : 'mine');
  const [statusFilter, setStatusFilter] = useState('');

  const [applyOpen, setApplyOpen] = useState(false);
  const [applyForm, setApplyForm] = useState({
    leave_type_id: '',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date().toISOString().slice(0, 10),
    reason: '',
  });
  const [saving, setSaving] = useState(false);

  const [reviewModal, setReviewModal] = useState(null); // { request, decision }
  const [reviewComment, setReviewComment] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        scope,
        ...(statusFilter ? { status: statusFilter } : {}),
      });
      const [reqRes, balRes, typeRes] = await Promise.all([
        api.get(`/leaves?${qs.toString()}`),
        api.get('/leaves/balances'),
        api.get('/leaves/types'),
      ]);
      setRequests(reqRes.data);
      setBalances(balRes.data);
      setLeaveTypes(typeRes.data);
      if (typeRes.data.length && !applyForm.leave_type_id) {
        setApplyForm((prev) => ({ ...prev, leave_type_id: String(typeRes.data[0].id) }));
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [scope, statusFilter, showToast]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleApply = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.post('/leaves', applyForm);
      showToast(`Leave request submitted (${res.total_days} working day(s)).`);
      setApplyOpen(false);
      setApplyForm((p) => ({ ...p, reason: '' }));
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    if (!reviewModal) return;
    setSaving(true);
    try {
      await api.patch(`/leaves/${reviewModal.request.id}/review`, {
        status: reviewModal.decision,
        comment: reviewComment,
      });
      showToast(`Leave request ${reviewModal.decision}.`);
      setReviewModal(null);
      setReviewComment('');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async (id) => {
    if (!window.confirm('Cancel this pending leave request?')) return;
    try {
      await api.patch(`/leaves/${id}/cancel`, {});
      showToast('Leave request cancelled.');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Leave Management</h1>
          <p className="page-subtitle">Check balances, request time off, and process team approvals.</p>
        </div>
        <div className="header-actions">
          {isManagerOrAbove && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => api.download('/reports/export/leaves', 'peoplehub-leaves.csv')}
            >
              <Download size={16} /> Export CSV
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => setApplyOpen(true)}>
            <Plus size={16} /> Apply for Leave
          </button>
        </div>
      </div>

      {/* Personal Leave Balance Cards */}
      <div className="grid-4 mb-5">
        {balances.slice(0, 4).map((lb) => {
          const pct = lb.allocated_days > 0
            ? Math.min(100, Math.round((lb.used_days / lb.allocated_days) * 100))
            : 0;
          return (
            <div key={lb.leave_type_id} className="card card-body">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="stat-label">{lb.name}</span>
                <span className="badge badge-neutral">{lb.code}</span>
              </div>
              <div style={{ marginTop: 8, display: 'flex', alignItems: 'baseline', gap: 6 }}>
                <span style={{ fontSize: 28, fontWeight: 800 }}>{lb.remaining_days}</span>
                <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>/ {lb.allocated_days} days left</span>
              </div>
              <div className="progress">
                <div className="progress-bar" style={{ width: `${pct}%`, background: lb.color }} />
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 6 }}>
                {lb.used_days} day(s) used this year
              </div>
            </div>
          );
        })}
      </div>

      <div className="card">
        <div className="toolbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            {isManagerOrAbove ? (
              <div className="tabs">
                <button type="button" className={`tab-btn ${scope === 'all' ? 'active' : ''}`} onClick={() => setScope('all')}>
                  Team &amp; All Requests
                </button>
                <button type="button" className={`tab-btn ${scope === 'mine' ? 'active' : ''}`} onClick={() => setScope('mine')}>
                  My Requests
                </button>
              </div>
            ) : (
              <div className="card-title">My Leave Requests</div>
            )}
          </div>
          <select className="select" style={{ width: 150 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        {loading ? (
          <div className="empty-state">
            <div className="spinner" />
            <p>Loading leave requests...</p>
          </div>
        ) : requests.length === 0 ? (
          <div className="empty-state">No leave requests found.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Type</th>
                  <th>Dates</th>
                  <th>Days</th>
                  <th>Reason</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((lr) => {
                  const canReview = isManagerOrAbove && lr.status === 'pending' && (isPrivileged || lr.employee_id !== user?.id);
                  const canCancel = lr.status === 'pending' && (lr.employee_id === user?.id || isPrivileged);
                  return (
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
                      <td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                          <span style={{ width: 8, height: 8, borderRadius: '50%', background: lr.leave_color }} />
                          {lr.leave_type}
                        </span>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', fontSize: 12.5 }}>
                        {lr.start_date} → {lr.end_date}
                      </td>
                      <td><strong>{lr.total_days}</strong></td>
                      <td style={{ maxWidth: 240 }}>
                        <div style={{ fontSize: 13 }}>{lr.reason}</div>
                        {lr.review_comment && (
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                            Note ({lr.reviewer_name}): {lr.review_comment}
                          </div>
                        )}
                      </td>
                      <td><StatusBadge value={lr.status} /></td>
                      <td>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
                          {canReview && (
                            <>
                              <button
                                type="button"
                                className="btn btn-teal btn-sm"
                                title="Approve"
                                onClick={() => setReviewModal({ request: lr, decision: 'approved' })}
                              >
                                <Check size={14} /> Approve
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost-danger btn-sm"
                                title="Reject"
                                onClick={() => setReviewModal({ request: lr, decision: 'rejected' })}
                              >
                                <X size={14} /> Reject
                              </button>
                            </>
                          )}
                          {canCancel && !canReview && (
                            <button
                              type="button"
                              className="btn btn-ghost-danger btn-sm"
                              onClick={() => handleCancel(lr.id)}
                            >
                              <Ban size={14} /> Cancel
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Apply Leave Modal */}
      <Modal
        open={applyOpen}
        title="Apply for Leave"
        onClose={() => setApplyOpen(false)}
        maxWidth={500}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setApplyOpen(false)}>Cancel</button>
            <button type="submit" form="apply-leave-form" className="btn btn-primary" disabled={saving}>
              {saving ? 'Submitting...' : 'Submit Request'}
            </button>
          </>
        }
      >
        <form id="apply-leave-form" onSubmit={handleApply} className="form-grid">
          <div className="form-group full">
            <label className="form-label">Leave Type *</label>
            <select
              className="select"
              value={applyForm.leave_type_id}
              onChange={(e) => setApplyForm((p) => ({ ...p, leave_type_id: e.target.value }))}
              required
            >
              {leaveTypes.map((lt) => (
                <option key={lt.id} value={lt.id}>
                  {lt.name} ({lt.is_paid ? 'Paid' : 'Unpaid'})
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Start Date *</label>
            <input type="date" className="input" value={applyForm.start_date} onChange={(e) => setApplyForm((p) => ({ ...p, start_date: e.target.value }))} required />
          </div>
          <div className="form-group">
            <label className="form-label">End Date *</label>
            <input type="date" className="input" value={applyForm.end_date} onChange={(e) => setApplyForm((p) => ({ ...p, end_date: e.target.value }))} required />
          </div>
          <div className="form-group full">
            <label className="form-label">Reason *</label>
            <textarea
              className="textarea"
              placeholder="Briefly explain your leave request..."
              value={applyForm.reason}
              onChange={(e) => setApplyForm((p) => ({ ...p, reason: e.target.value }))}
              required
            />
          </div>
        </form>
      </Modal>

      {/* Review Leave Modal */}
      <Modal
        open={Boolean(reviewModal)}
        title={reviewModal?.decision === 'approved' ? 'Approve Leave Request' : 'Reject Leave Request'}
        onClose={() => setReviewModal(null)}
        maxWidth={460}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setReviewModal(null)}>Cancel</button>
            <button
              type="submit"
              form="review-leave-form"
              className={`btn ${reviewModal?.decision === 'approved' ? 'btn-teal' : 'btn-danger'}`}
              disabled={saving}
            >
              {saving ? 'Processing...' : reviewModal?.decision === 'approved' ? 'Confirm Approval' : 'Confirm Rejection'}
            </button>
          </>
        }
      >
        {reviewModal && (
          <form id="review-leave-form" onSubmit={handleReviewSubmit} style={{ display: 'grid', gap: 12 }}>
            <p style={{ color: 'var(--text-secondary)', fontSize: 13.5 }}>
              <strong>{reviewModal.request.first_name} {reviewModal.request.last_name}</strong> requested{' '}
              <strong>{reviewModal.request.total_days} day(s)</strong> of {reviewModal.request.leave_type} (
              {reviewModal.request.start_date} to {reviewModal.request.end_date}).
            </p>
            <div className="form-group">
              <label className="form-label">Comment (optional)</label>
              <textarea
                className="textarea"
                placeholder="Add a note for the employee..."
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
              />
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
