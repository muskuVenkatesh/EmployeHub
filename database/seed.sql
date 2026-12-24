-- ============================================================================
-- PeopleHub — Employee Management System
-- Seed Reference Data (Departments & Leave Types)
--
-- For full demo seeding including employees with properly hashed bcrypt
-- passwords, 10 weekdays of attendance logs, leave balances & requests, run:
--   cd backend && npm run db:init
-- (Or set AUTO_INIT_DB=true in docker-compose.yml / ECS environment.)
-- ============================================================================

USE peoplehub;

INSERT IGNORE INTO departments (name, code, description, budget, location) VALUES
  ('Engineering', 'ENG', 'Platform, frontend, backend, and cloud infrastructure teams.', 1250000.00, 'San Francisco, HQ'),
  ('People & HR', 'HR', 'Talent acquisition, onboarding, employee relations, and payroll.', 420000.00, 'San Francisco, HQ'),
  ('Product', 'PRD', 'Product strategy, UX research, and design systems.', 580000.00, 'New York'),
  ('Finance', 'FIN', 'Accounting, FP&A, compliance, and procurement.', 490000.00, 'New York'),
  ('Sales', 'SLS', 'Enterprise sales, account management, and revenue operations.', 760000.00, 'Chicago'),
  ('Operations', 'OPS', 'Workplace operations, IT support, and vendor management.', 390000.00, 'Austin');

INSERT IGNORE INTO leave_types (name, code, default_days, is_paid, color, description) VALUES
  ('Annual Leave', 'ANN', 20, 1, '#4f46e5', 'Paid annual vacation leave'),
  ('Sick Leave', 'SICK', 12, 1, '#ef4444', 'Medical and health recovery days'),
  ('Personal Leave', 'PER', 5, 1, '#f59e0b', 'Personal or family errands'),
  ('Parental Leave', 'PAR', 30, 1, '#0d9488', 'Maternity, paternity, or adoption leave'),
  ('Unpaid Leave', 'UNP', 15, 0, '#64748b', 'Approved leave without pay');
