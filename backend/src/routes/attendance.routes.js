const express = require('express');
const { pool } = require('../config/db');
const { authenticate, authorize, isPrivileged } = require('../middleware/auth');
const { recordAudit } = require('../utils/audit');
const { calculateWorkHours, isValidDate, todayIso, currentTimeSql } = require('../utils/dates');

const router = express.Router();

// GET /api/attendance — List attendance logs (scoped by RBAC)
router.get('/', authenticate, async (req, res, next) => {
  try {
    const from = isValidDate(req.query.from) ? req.query.from : null;
    const to = isValidDate(req.query.to) ? req.query.to : null;
    const employeeId = req.query.employeeId ? Number(req.query.employeeId) : null;
    const departmentId = req.query.departmentId ? Number(req.query.departmentId) : null;
    const status = String(req.query.status || '').trim();
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));

    const where = [];
    const params = [];

    if (req.user.role === 'employee') {
      where.push('a.employee_id = ?');
      params.push(req.user.id);
    } else if (req.user.role === 'manager') {
      where.push('(a.employee_id = ? OR e.manager_id = ? OR e.department_id = ?)');
      params.push(req.user.id, req.user.id, req.user.department_id);
    } else if (employeeId) {
      where.push('a.employee_id = ?');
      params.push(employeeId);
    }

    if (req.user.role !== 'employee' && employeeId && isPrivileged(req.user.role) === false) {
      where.push('a.employee_id = ?');
      params.push(employeeId);
    }
    if (departmentId) {
      where.push('e.department_id = ?');
      params.push(departmentId);
    }
    if (from) {
      where.push('a.work_date >= ?');
      params.push(from);
    }
    if (to) {
      where.push('a.work_date <= ?');
      params.push(to);
    }
    if (status) {
      where.push('a.status = ?');
      params.push(status);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [rows] = await pool.query(
      `SELECT a.id, a.employee_id, a.work_date, a.check_in, a.check_out, a.work_hours,
              a.status, a.notes, a.updated_at,
              e.employee_code, e.first_name, e.last_name, e.job_title, e.avatar_color,
              d.name AS department_name
       FROM attendance a
       JOIN employees e ON e.id = a.employee_id
       LEFT JOIN departments d ON d.id = e.department_id
       ${whereSql}
       ORDER BY a.work_date DESC, e.first_name ASC
       LIMIT ?`,
      [...params, limit]
    );

    res.json({ data: rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/attendance/today — Logged-in user's status for today
router.get('/today', authenticate, async (req, res, next) => {
  try {
    const today = todayIso();
    const [rows] = await pool.execute(
      'SELECT * FROM attendance WHERE employee_id = ? AND work_date = ? LIMIT 1',
      [req.user.id, today]
    );
    res.json({ today, record: rows[0] || null });
  } catch (err) {
    next(err);
  }
});

// POST /api/attendance/check-in — Self clock-in
router.post('/check-in', authenticate, async (req, res, next) => {
  try {
    const today = todayIso();
    const nowTime = currentTimeSql();
    const mode = req.body.mode === 'remote' ? 'remote' : 'present';
    const notes = req.body.notes ? String(req.body.notes).slice(0, 250) : null;

    const [existing] = await pool.execute(
      'SELECT id, check_in FROM attendance WHERE employee_id = ? AND work_date = ? LIMIT 1',
      [req.user.id, today]
    );

    if (existing.length && existing[0].check_in) {
      return res.status(409).json({ error: 'You have already checked in today.' });
    }

    // Mark late if after 09:30 UTC (only for office check-in)
    const hour = Number(nowTime.slice(0, 2));
    const min = Number(nowTime.slice(3, 5));
    const computedStatus = mode === 'remote'
      ? 'remote'
      : (hour > 9 || (hour === 9 && min > 30)) ? 'late' : 'present';

    if (existing.length) {
      await pool.execute(
        `UPDATE attendance SET check_in = ?, status = ?, notes = ?, recorded_by = ?
         WHERE id = ?`,
        [nowTime, computedStatus, notes, req.user.id, existing[0].id]
      );
    } else {
      await pool.execute(
        `INSERT INTO attendance (employee_id, work_date, check_in, status, notes, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [req.user.id, today, nowTime, computedStatus, notes, req.user.id]
      );
    }

    const [[record]] = await pool.execute(
      'SELECT * FROM attendance WHERE employee_id = ? AND work_date = ?',
      [req.user.id, today]
    );

    res.status(201).json({ message: 'Checked in successfully.', record });
  } catch (err) {
    next(err);
  }
});

// POST /api/attendance/check-out — Self clock-out
router.post('/check-out', authenticate, async (req, res, next) => {
  try {
    const today = todayIso();
    const nowTime = currentTimeSql();

    const [existing] = await pool.execute(
      'SELECT * FROM attendance WHERE employee_id = ? AND work_date = ? LIMIT 1',
      [req.user.id, today]
    );

    if (!existing.length || !existing[0].check_in) {
      return res.status(400).json({ error: 'You need to check in before checking out.' });
    }
    if (existing[0].check_out) {
      return res.status(409).json({ error: 'You have already checked out today.' });
    }

    const hours = calculateWorkHours(existing[0].check_in, nowTime);
    const updatedStatus = hours > 0 && hours < 4.5 && existing[0].status === 'present'
      ? 'half_day'
      : existing[0].status;

    await pool.execute(
      `UPDATE attendance SET check_out = ?, work_hours = ?, status = ?, recorded_by = ?
       WHERE id = ?`,
      [nowTime, hours, updatedStatus, req.user.id, existing[0].id]
    );

    const [[record]] = await pool.execute('SELECT * FROM attendance WHERE id = ?', [existing[0].id]);
    res.json({ message: 'Checked out successfully.', record });
  } catch (err) {
    next(err);
  }
});

// POST /api/attendance/record — Admin / HR / Manager manual entry
router.post('/record', authenticate, authorize('admin', 'hr', 'manager'), async (req, res, next) => {
  try {
    const employeeId = Number(req.body.employee_id);
    const workDate = req.body.work_date;
    const status = req.body.status || 'present';
    const checkIn = req.body.check_in || null;
    const checkOut = req.body.check_out || null;
    const notes = req.body.notes ? String(req.body.notes).slice(0, 250) : null;

    if (!employeeId || !isValidDate(workDate)) {
      return res.status(400).json({ error: 'Valid employee_id and work_date (YYYY-MM-DD) are required.' });
    }

    const workHours = calculateWorkHours(checkIn, checkOut);

    await pool.execute(
      `INSERT INTO attendance (employee_id, work_date, check_in, check_out, work_hours, status, notes, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         check_in = VALUES(check_in),
         check_out = VALUES(check_out),
         work_hours = VALUES(work_hours),
         status = VALUES(status),
         notes = VALUES(notes),
         recorded_by = VALUES(recorded_by)`,
      [employeeId, workDate, checkIn, checkOut, workHours, status, notes, req.user.id]
    );

    await recordAudit({
      actorId: req.user.id,
      action: 'UPSERT_ATTENDANCE',
      entityType: 'attendance',
      entityId: `${employeeId}:${workDate}`,
      details: { status, checkIn, checkOut, workHours },
      ipAddress: req.ip,
    });

    res.status(201).json({ message: 'Attendance record saved.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
