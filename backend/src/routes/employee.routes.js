const express = require('express');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { authenticate, authorize, isPrivileged } = require('../middleware/auth');
const { recordAudit } = require('../utils/audit');
const { isValidEmail, isValidDate } = require('../utils/dates');

const router = express.Router();

const AVATAR_COLORS = ['#4f46e5', '#0d9488', '#2563eb', '#7c3aed', '#db2777', '#ea580c', '#059669', '#0891b2'];

// GET /api/employees — Search, filter, paginate
router.get('/', authenticate, async (req, res, next) => {
  try {
    const search = String(req.query.search || '').trim();
    const departmentId = req.query.departmentId ? Number(req.query.departmentId) : null;
    const status = String(req.query.status || '').trim();
    const role = String(req.query.role || '').trim();
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const offset = (page - 1) * limit;

    const where = [];
    const params = [];

    if (search) {
      where.push('(e.first_name LIKE ? OR e.last_name LIKE ? OR e.email LIKE ? OR e.employee_code LIKE ? OR e.job_title LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like, like, like, like);
    }
    if (departmentId) {
      where.push('e.department_id = ?');
      params.push(departmentId);
    }
    if (status) {
      where.push('e.status = ?');
      params.push(status);
    }
    if (role) {
      where.push('e.role = ?');
      params.push(role);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const includeSalary = isPrivileged(req.user.role);

    const [[{ total }]] = await pool.execute(
      `SELECT COUNT(*) AS total FROM employees e ${whereSql}`,
      params
    );

    const salaryCol = includeSalary ? 'e.salary,' : '';
    const [rows] = await pool.query(
      `SELECT e.id, e.employee_code, e.first_name, e.last_name, e.email, e.role,
              e.phone, e.job_title, e.department_id, e.manager_id, e.employment_type,
              e.status, ${salaryCol} e.hire_date, e.avatar_color, e.last_login_at,
              d.name AS department_name, d.code AS department_code,
              CONCAT(m.first_name, ' ', m.last_name) AS manager_name
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN employees m ON m.id = e.manager_id
       ${whereSql}
       ORDER BY e.id ASC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json({
      data: rows,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/employees/managers — Lightweight list for dropdowns
router.get('/managers', authenticate, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, employee_code, first_name, last_name, job_title, role
       FROM employees
       WHERE status = 'active'
       ORDER BY first_name, last_name`
    );
    res.json({ data: rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/employees/:id — Detailed profile with attendance & leaves
router.get('/:id', authenticate, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid employee ID.' });

    const canViewPrivate = isPrivileged(req.user.role) || req.user.id === id;

    const [rows] = await pool.execute(
      `SELECT e.id, e.employee_code, e.first_name, e.last_name, e.email, e.role,
              e.phone, e.job_title, e.department_id, e.manager_id, e.employment_type,
              e.status, e.salary, e.hire_date, e.date_of_birth, e.address,
              e.emergency_contact, e.avatar_color, e.last_login_at, e.created_at,
              d.name AS department_name, d.code AS department_code,
              CONCAT(m.first_name, ' ', m.last_name) AS manager_name
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN employees m ON m.id = e.manager_id
       WHERE e.id = ? LIMIT 1`,
      [id]
    );

    if (!rows.length) return res.status(404).json({ error: 'Employee not found.' });

    const employee = rows[0];
    if (!canViewPrivate) {
      delete employee.salary;
      delete employee.date_of_birth;
      delete employee.address;
      delete employee.emergency_contact;
    }

    const canViewHistory = canViewPrivate || employee.manager_id === req.user.id;
    let recentAttendance = [];
    let leaveHistory = [];
    let leaveBalances = [];

    if (canViewHistory) {
      [recentAttendance] = await pool.execute(
        `SELECT id, work_date, check_in, check_out, work_hours, status, notes
         FROM attendance WHERE employee_id = ?
         ORDER BY work_date DESC LIMIT 15`,
        [id]
      );
      [leaveHistory] = await pool.execute(
        `SELECT lr.id, lr.start_date, lr.end_date, lr.total_days, lr.reason,
                lr.status, lr.review_comment, lr.created_at,
                lt.name AS leave_type, lt.color AS leave_color,
                CONCAT(r.first_name, ' ', r.last_name) AS reviewer_name
         FROM leave_requests lr
         JOIN leave_types lt ON lt.id = lr.leave_type_id
         LEFT JOIN employees r ON r.id = lr.reviewed_by
         WHERE lr.employee_id = ?
         ORDER BY lr.created_at DESC LIMIT 10`,
        [id]
      );
      const year = new Date().getUTCFullYear();
      [leaveBalances] = await pool.execute(
        `SELECT lb.allocated_days, lb.used_days,
                (lb.allocated_days - lb.used_days) AS remaining_days,
                lt.name, lt.code, lt.color
         FROM leave_balances lb
         JOIN leave_types lt ON lt.id = lb.leave_type_id
         WHERE lb.employee_id = ? AND lb.year = ?
         ORDER BY lt.id`,
        [id, year]
      );
    }

    const [directReports] = await pool.execute(
      `SELECT id, employee_code, first_name, last_name, job_title, status, avatar_color
       FROM employees WHERE manager_id = ? ORDER BY first_name`,
      [id]
    );

    res.json({
      employee,
      recentAttendance,
      leaveHistory,
      leaveBalances,
      directReports,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/employees — Create new employee (Admin / HR only)
router.post('/', authenticate, authorize('admin', 'hr'), async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const {
      first_name, last_name, email, password, role = 'employee',
      phone = null, job_title, department_id = null, manager_id = null,
      employment_type = 'full_time', status = 'active', salary = 0,
      hire_date, date_of_birth = null, address = null, emergency_contact = null,
    } = req.body;

    if (!first_name || !last_name || !isValidEmail(email) || !job_title || !isValidDate(hire_date)) {
      return res.status(400).json({
        error: 'first_name, last_name, valid email, job_title, and hire_date (YYYY-MM-DD) are required.',
      });
    }

    // Only admin can create another admin
    const safeRole = role === 'admin' && req.user.role !== 'admin' ? 'hr' : role;
    const rawPassword = password && String(password).length >= 8 ? String(password) : 'Welcome@123';
    const passwordHash = await bcrypt.hash(rawPassword, 10);

    await conn.beginTransaction();

    // Generate next employee code
    const [[{ maxId }]] = await conn.query('SELECT COALESCE(MAX(id), 0) AS maxId FROM employees');
    const employeeCode = req.body.employee_code || `PH-${1001 + Number(maxId)}`;
    const avatarColor = AVATAR_COLORS[Number(maxId) % AVATAR_COLORS.length];

    const [result] = await conn.execute(
      `INSERT INTO employees
        (employee_code, first_name, last_name, email, password_hash, role, phone, job_title,
         department_id, manager_id, employment_type, status, salary, hire_date, date_of_birth,
         address, emergency_contact, avatar_color)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        employeeCode,
        String(first_name).trim(),
        String(last_name).trim(),
        String(email).trim().toLowerCase(),
        passwordHash,
        safeRole,
        phone || null,
        String(job_title).trim(),
        department_id ? Number(department_id) : null,
        manager_id ? Number(manager_id) : null,
        employment_type,
        status,
        Number(salary) || 0,
        hire_date,
        date_of_birth || null,
        address || null,
        emergency_contact || null,
        avatarColor,
      ]
    );

    const newEmpId = result.insertId;
    const year = new Date().getUTCFullYear();
    const [leaveTypes] = await conn.query('SELECT id, default_days FROM leave_types');
    for (const lt of leaveTypes) {
      await conn.execute(
        `INSERT INTO leave_balances (employee_id, leave_type_id, year, allocated_days, used_days)
         VALUES (?, ?, ?, ?, 0)`,
        [newEmpId, lt.id, year, lt.default_days]
      );
    }

    await conn.commit();

    await recordAudit({
      actorId: req.user.id,
      action: 'CREATE_EMPLOYEE',
      entityType: 'employee',
      entityId: newEmpId,
      details: { email, role: safeRole, department_id },
      ipAddress: req.ip,
    });

    res.status(201).json({
      id: newEmpId,
      employee_code: employeeCode,
      message: 'Employee created successfully.',
    });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

// PUT /api/employees/:id — Admin/HR full update; employee can update own contact fields
router.put('/:id', authenticate, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid employee ID.' });

    const privileged = isPrivileged(req.user.role);
    if (!privileged && req.user.id !== id) {
      return res.status(403).json({ error: 'You do not have permission to edit this employee.' });
    }

    const [existing] = await pool.execute('SELECT * FROM employees WHERE id = ?', [id]);
    if (!existing.length) return res.status(404).json({ error: 'Employee not found.' });

    const allowedFields = privileged
      ? ['first_name', 'last_name', 'email', 'role', 'phone', 'job_title', 'department_id',
         'manager_id', 'employment_type', 'status', 'salary', 'hire_date', 'date_of_birth',
         'address', 'emergency_contact']
      : ['phone', 'address', 'emergency_contact'];

    const updates = [];
    const values = [];

    for (const field of allowedFields) {
      if (Object.prototype.hasOwnProperty.call(req.body, field)) {
        let val = req.body[field];
        if (field === 'role' && val === 'admin' && req.user.role !== 'admin') {
          continue;
        }
        if (field === 'email' && val) val = String(val).trim().toLowerCase();
        if ((field === 'department_id' || field === 'manager_id') && (val === '' || val === null)) {
          val = null;
        }
        if (field === 'date_of_birth' && val === '') val = null;
        if (field === 'salary') val = Number(val) || 0;
        updates.push(`${field} = ?`);
        values.push(val);
      }
    }

    if (privileged && req.body.new_password && String(req.body.new_password).length >= 8) {
      const hash = await bcrypt.hash(String(req.body.new_password), 10);
      updates.push('password_hash = ?');
      values.push(hash);
    }

    if (!updates.length) {
      return res.status(400).json({ error: 'No valid fields provided for update.' });
    }

    values.push(id);
    await pool.execute(`UPDATE employees SET ${updates.join(', ')} WHERE id = ?`, values);

    await recordAudit({
      actorId: req.user.id,
      action: 'UPDATE_EMPLOYEE',
      entityType: 'employee',
      entityId: id,
      details: { fields: allowedFields.filter((f) => f in req.body) },
      ipAddress: req.ip,
    });

    res.json({ message: 'Employee updated successfully.' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/employees/:id — Soft deactivate by default (Admin only for hard delete)
router.delete('/:id', authenticate, authorize('admin', 'hr'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid employee ID.' });
    if (id === req.user.id) {
      return res.status(400).json({ error: 'You cannot delete or deactivate your own account.' });
    }

    const hardDelete = req.query.hard === 'true';
    if (hardDelete) {
      if (req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Only Admin can permanently delete employees.' });
      }
      await pool.execute('DELETE FROM employees WHERE id = ?', [id]);
    } else {
      await pool.execute("UPDATE employees SET status = 'inactive' WHERE id = ?", [id]);
    }

    await recordAudit({
      actorId: req.user.id,
      action: hardDelete ? 'DELETE_EMPLOYEE' : 'DEACTIVATE_EMPLOYEE',
      entityType: 'employee',
      entityId: id,
      ipAddress: req.ip,
    });

    res.json({ message: hardDelete ? 'Employee permanently deleted.' : 'Employee deactivated.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
