const express = require('express');
const { pool } = require('../config/db');
const { authenticate, authorize, isPrivileged } = require('../middleware/auth');
const { toCsv } = require('../utils/csv');
const { isValidDate } = require('../utils/dates');

const router = express.Router();

// All reports require Manager, HR, or Admin
router.use(authenticate, authorize('admin', 'hr', 'manager'));

// GET /api/reports/headcount — Department headcount & payroll summary
router.get('/headcount', async (req, res, next) => {
  try {
    const includePayroll = isPrivileged(req.user.role);
    const payrollSelect = includePayroll
      ? 'COALESCE(SUM(CASE WHEN e.status IN (\'active\', \'on_leave\') THEN e.salary ELSE 0 END), 0) AS total_payroll, COALESCE(ROUND(AVG(CASE WHEN e.status IN (\'active\', \'on_leave\') THEN e.salary END), 2), 0) AS avg_salary,'
      : '';

    const [departments] = await pool.query(`
      SELECT
        d.id, d.name, d.code, d.location, d.budget,
        COUNT(e.id) AS total_employees,
        SUM(CASE WHEN e.status = 'active' THEN 1 ELSE 0 END) AS active_count,
        SUM(CASE WHEN e.status = 'on_leave' THEN 1 ELSE 0 END) AS on_leave_count,
        SUM(CASE WHEN e.employment_type = 'full_time' THEN 1 ELSE 0 END) AS full_time_count,
        SUM(CASE WHEN e.employment_type IN ('part_time', 'contract', 'intern') THEN 1 ELSE 0 END) AS other_type_count,
        ${payrollSelect}
        CONCAT(m.first_name, ' ', m.last_name) AS manager_name
      FROM departments d
      LEFT JOIN employees e ON e.department_id = d.id
      LEFT JOIN employees m ON m.id = d.manager_id
      GROUP BY d.id
      ORDER BY total_employees DESC
    `);

    const [roleBreakdown] = await pool.query(`
      SELECT role, COUNT(*) AS count FROM employees WHERE status IN ('active', 'on_leave') GROUP BY role
    `);

    const [employmentTypes] = await pool.query(`
      SELECT employment_type, COUNT(*) AS count FROM employees WHERE status IN ('active', 'on_leave') GROUP BY employment_type
    `);

    res.json({ departments, roleBreakdown, employmentTypes, includePayroll });
  } catch (err) {
    next(err);
  }
});

// GET /api/reports/attendance — Aggregated attendance report
router.get('/attendance', async (req, res, next) => {
  try {
    const from = isValidDate(req.query.from) ? req.query.from : null;
    const to = isValidDate(req.query.to) ? req.query.to : null;
    const joinConditions = ['a.employee_id = e.id'];
    const whereConditions = [];
    const params = [];

    if (from) {
      joinConditions.push('a.work_date >= ?');
      params.push(from);
    }
    if (to) {
      joinConditions.push('a.work_date <= ?');
      params.push(to);
    }
    if (req.user.role === 'manager') {
      whereConditions.push('(e.manager_id = ? OR e.department_id = ?)');
      params.push(req.user.id, req.user.department_id);
    }

    const whereSql = whereConditions.length ? `WHERE ${whereConditions.join(' AND ')}` : '';
    const [rows] = await pool.execute(
      `SELECT
        e.id AS employee_id, e.employee_code,
        CONCAT(e.first_name, ' ', e.last_name) AS employee_name,
        d.name AS department_name,
        COUNT(a.id) AS total_records,
        SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) AS present_days,
        SUM(CASE WHEN a.status = 'remote' THEN 1 ELSE 0 END) AS remote_days,
        SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END) AS late_days,
        SUM(CASE WHEN a.status = 'half_day' THEN 1 ELSE 0 END) AS half_days,
        SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) AS absent_days,
        SUM(CASE WHEN a.status = 'on_leave' THEN 1 ELSE 0 END) AS leave_days,
        COALESCE(ROUND(SUM(a.work_hours), 2), 0) AS total_hours
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN attendance a ON ${joinConditions.join(' AND ')}
       ${whereSql}
       GROUP BY e.id
       ORDER BY e.first_name`,
      params
    );

    res.json({ data: rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/reports/leaves — Leave utilization report
router.get('/leaves', async (req, res, next) => {
  try {
    const year = Number(req.query.year) || new Date().getUTCFullYear();
    const [byType] = await pool.execute(
      `SELECT lt.name, lt.code, lt.color,
              COUNT(lr.id) AS total_requests,
              SUM(CASE WHEN lr.status = 'approved' THEN 1 ELSE 0 END) AS approved_requests,
              SUM(CASE WHEN lr.status = 'pending' THEN 1 ELSE 0 END) AS pending_requests,
              SUM(CASE WHEN lr.status = 'rejected' THEN 1 ELSE 0 END) AS rejected_requests,
              COALESCE(SUM(CASE WHEN lr.status = 'approved' THEN lr.total_days ELSE 0 END), 0) AS total_days_approved
       FROM leave_types lt
       LEFT JOIN leave_requests lr ON lr.leave_type_id = lt.id AND YEAR(lr.start_date) = ?
       GROUP BY lt.id
       ORDER BY total_days_approved DESC`,
      [year]
    );

    const [byEmployee] = await pool.execute(
      `SELECT e.employee_code, CONCAT(e.first_name, ' ', e.last_name) AS employee_name,
              d.name AS department_name,
              COALESCE(SUM(lb.allocated_days), 0) AS total_allocated,
              COALESCE(SUM(lb.used_days), 0) AS total_used,
              COALESCE(SUM(lb.allocated_days - lb.used_days), 0) AS total_remaining
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN leave_balances lb ON lb.employee_id = e.id AND lb.year = ?
       GROUP BY e.id
       ORDER BY total_used DESC`,
      [year]
    );

    res.json({ year, byType, byEmployee });
  } catch (err) {
    next(err);
  }
});

// GET /api/reports/export/:type — CSV download (employees | attendance | leaves)
router.get('/export/:type', async (req, res, next) => {
  try {
    const { type } = req.params;
    const includePayroll = isPrivileged(req.user.role);

    if (type === 'employees') {
      const [rows] = await pool.query(`
        SELECT e.employee_code, e.first_name, e.last_name, e.email, e.phone,
               e.job_title, e.role, d.name AS department, e.employment_type,
               e.status, ${includePayroll ? 'e.salary,' : ''} e.hire_date
        FROM employees e
        LEFT JOIN departments d ON d.id = e.department_id
        ORDER BY e.employee_code
      `);
      const columns = [
        { key: 'employee_code', label: 'Employee Code' },
        { key: 'first_name', label: 'First Name' },
        { key: 'last_name', label: 'Last Name' },
        { key: 'email', label: 'Email' },
        { key: 'phone', label: 'Phone' },
        { key: 'job_title', label: 'Job Title' },
        { key: 'role', label: 'Role' },
        { key: 'department', label: 'Department' },
        { key: 'employment_type', label: 'Employment Type' },
        { key: 'status', label: 'Status' },
        ...(includePayroll ? [{ key: 'salary', label: 'Salary' }] : []),
        { key: 'hire_date', label: 'Hire Date' },
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="peoplehub-employees.csv"');
      return res.send(toCsv(columns, rows));
    }

    if (type === 'attendance') {
      const [rows] = await pool.query(`
        SELECT a.work_date, e.employee_code, CONCAT(e.first_name, ' ', e.last_name) AS employee_name,
               d.name AS department, a.check_in, a.check_out, a.work_hours, a.status, a.notes
        FROM attendance a
        JOIN employees e ON e.id = a.employee_id
        LEFT JOIN departments d ON d.id = e.department_id
        ORDER BY a.work_date DESC, e.employee_code
        LIMIT 5000
      `);
      const columns = [
        { key: 'work_date', label: 'Date' },
        { key: 'employee_code', label: 'Employee Code' },
        { key: 'employee_name', label: 'Employee' },
        { key: 'department', label: 'Department' },
        { key: 'check_in', label: 'Check In' },
        { key: 'check_out', label: 'Check Out' },
        { key: 'work_hours', label: 'Hours' },
        { key: 'status', label: 'Status' },
        { key: 'notes', label: 'Notes' },
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="peoplehub-attendance.csv"');
      return res.send(toCsv(columns, rows));
    }

    if (type === 'leaves') {
      const [rows] = await pool.query(`
        SELECT lr.id, e.employee_code, CONCAT(e.first_name, ' ', e.last_name) AS employee_name,
               d.name AS department, lt.name AS leave_type, lr.start_date, lr.end_date,
               lr.total_days, lr.status, lr.reason, lr.review_comment
        FROM leave_requests lr
        JOIN employees e ON e.id = lr.employee_id
        LEFT JOIN departments d ON d.id = e.department_id
        JOIN leave_types lt ON lt.id = lr.leave_type_id
        ORDER BY lr.created_at DESC
        LIMIT 5000
      `);
      const columns = [
        { key: 'id', label: 'Request ID' },
        { key: 'employee_code', label: 'Employee Code' },
        { key: 'employee_name', label: 'Employee' },
        { key: 'department', label: 'Department' },
        { key: 'leave_type', label: 'Leave Type' },
        { key: 'start_date', label: 'Start Date' },
        { key: 'end_date', label: 'End Date' },
        { key: 'total_days', label: 'Days' },
        { key: 'status', label: 'Status' },
        { key: 'reason', label: 'Reason' },
        { key: 'review_comment', label: 'Reviewer Comment' },
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="peoplehub-leaves.csv"');
      return res.send(toCsv(columns, rows));
    }

    res.status(400).json({ error: 'Unknown export type. Use employees, attendance, or leaves.' });
  } catch (err) {
    next(err);
  }
});

// GET /api/reports/audit — Admin only audit trail
router.get('/audit', authorize('admin'), async (req, res, next) => {
  try {
    const [rows] = await pool.query(`
      SELECT a.id, a.action, a.entity_type, a.entity_id, a.details, a.ip_address, a.created_at,
             CONCAT(e.first_name, ' ', e.last_name) AS actor_name,
             e.email AS actor_email, e.role AS actor_role
      FROM audit_logs a
      LEFT JOIN employees e ON e.id = a.actor_id
      ORDER BY a.created_at DESC
      LIMIT 100
    `);
    res.json({ data: rows });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
