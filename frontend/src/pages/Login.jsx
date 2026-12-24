import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ShieldCheck, Users, Clock, BarChart3, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const DEMO_ACCOUNTS = [
  { role: 'Admin', email: 'admin@peoplehub.io', password: 'Admin@123', hint: 'Full access + Audit' },
  { role: 'HR Lead', email: 'hr@peoplehub.io', password: 'Hr@12345', hint: 'People, Leave, Payroll' },
  { role: 'Manager', email: 'manager@peoplehub.io', password: 'Manager@123', hint: 'Team & Approvals' },
  { role: 'Employee', email: 'employee@peoplehub.io', password: 'Employee@123', hint: 'Self-service portal' },
];

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('admin@peoplehub.io');
  const [password, setPassword] = useState('Admin@123');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
      navigate('/dashboard');
    } catch (err) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const quickFill = (acct) => {
    setEmail(acct.email);
    setPassword(acct.password);
    setError('');
  };

  return (
    <div className="login-page">
      <div className="login-hero">
        <div style={{ position: 'relative', zIndex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="brand-mark" style={{ width: 42, height: 42, fontSize: 17 }}>PH</div>
            <div>
              <div style={{ fontSize: 20, fontWeight: 800 }}>PeopleHub</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>Employee Management System</div>
            </div>
          </div>

          <h1>Manage your people with clarity and control.</h1>
          <p>
            One secure workspace for employee profiles, daily attendance, leave approvals,
            department structure, and actionable workforce reports.
          </p>

          <div className="hero-features">
            <div className="hero-feature">
              <div className="hero-feature-icon"><ShieldCheck size={18} /></div>
              <span>JWT Authentication &amp; Role-Based Access Control (Admin, HR, Manager, Employee)</span>
            </div>
            <div className="hero-feature">
              <div className="hero-feature-icon"><Users size={18} /></div>
              <span>Complete employee lifecycle, org directory &amp; department budgets</span>
            </div>
            <div className="hero-feature">
              <div className="hero-feature-icon"><Clock size={18} /></div>
              <span>One-click clock-in/out attendance tracking &amp; leave balance workflows</span>
            </div>
            <div className="hero-feature">
              <div className="hero-feature-icon"><BarChart3 size={18} /></div>
              <span>Live analytics dashboards &amp; formula-safe CSV report exports</span>
            </div>
          </div>
        </div>

        {/* <div className="stack-pills">
          {['React', 'Node.js', 'MySQL', 'Docker', 'AWS ECS', 'ECR', 'RDS'].map((tech) => (
            <span key={tech} className="stack-pill">{tech}</span>
          ))}
        </div> */}
      </div>

      <div className="login-panel">
        <div className="login-card">
          <h2 style={{ fontSize: 24, fontWeight: 800 }}>Sign in</h2>
          <p style={{ color: 'var(--text-muted)', marginTop: 6, marginBottom: 22 }}>
            Access your PeopleHub workspace
          </p>

          {error && <div className="alert alert-danger">{error}</div>}

          <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 14 }}>
            <div className="form-group">
              <label className="form-label" htmlFor="login-email">Work email</label>
              <input
                id="login-email"
                type="email"
                className="input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@peoplehub.io"
                required
                autoComplete="email"
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="login-password">Password</label>
              <input
                id="login-password"
                type="password"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                autoComplete="current-password"
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
              style={{ marginTop: 4, padding: '11px 16px' }}
            >
              <span>{submitting ? 'Signing in...' : 'Sign in to PeopleHub'}</span>
              <ArrowRight size={16} />
            </button>
          </form>

          <div style={{ marginTop: 26, paddingTop: 18, borderTop: '1px solid var(--border)' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
              DEMO ROLE ACCOUNTS (CLICK TO FILL)
            </div>
            <div className="demo-grid">
              {DEMO_ACCOUNTS.map((acct) => (
                <button
                  key={acct.email}
                  type="button"
                  className="demo-btn"
                  onClick={() => quickFill(acct)}
                >
                  <div className="demo-btn-role">{acct.role}</div>
                  <div className="demo-btn-email">{acct.hint}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
