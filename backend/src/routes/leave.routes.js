const express = require('express');
const { pool } = require('../config/db');
const { authenticate, authorize, isPrivileged } = require('../middleware/auth');
const { recordAudit } = require('../utils/audit');
const { calculateBusinessDays, isValidDate } = require('../utils/dates');

const router = express.Router();

// GET /api/leaves/types
router.get('/types', authenticate, async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT * FROM leave_types ORDER BY id ASC');
    res.json({ data: rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/leaves/balances — Logged-in user (or specified employee for Admin/HR)
router.get('/balances', authenticate, async (req, res, next) => {
  try {
    const year = Number(req.query.year) || new Date().getUTCFullYear();
    const targetId = isPrivileged(req.user.role) && req.query.employeeId
      ? Number(req.query.employeeId)
      : req.user.id;

    const [rows] = await pool.execute(
      `SELECT lb.id, lb.leave_type_id, lb.year, lb.allocated_days, lb.used_days,
              (lb.allocated_days - lb.used_days) AS remaining_days,
              lt.name, lt.code, lt.is_paid, lt.color
       FROM leave_balances lb
       JOIN leave_types lt ON lt.id = lb.leave_type_id
       WHERE lb.employee_id = ? AND lb.year = ?
       ORDER BY lt.id`,
      [targetId, year]
    );
    res.json({ data: rows, year });
  } catch (err) {
    next(err);
  }
});

// GET /api/leaves — Scoped by role
router.get('/', authenticate, async (req, res, next) => {
  try {
    const status = String(req.query.status || '').trim();
    const scope = String(req.query.scope || 'all').trim();
    const where = [];
    const params = [];

    if (scope === 'mine' || req.user.role === 'employee') {
      where.push('lr.employee_id = ?');
      params.push(req.user.id);
    } else if (req.user.role === 'manager') {
      where.push('(lr.employee_id = ? OR e.manager_id = ? OR e.department_id = ?)');
      params.push(req.user.id, req.user.id, req.user.department_id);
    }

    if (status) {
      where.push('lr.status = ?');
      params.push(status);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [rows] = await pool.execute(
      `SELECT lr.id, lr.employee_id, lr.leave_type_id, lr.start_date, lr.end_date,
              lr.total_days, lr.reason, lr.status, lr.review_comment, lr.reviewed_at,
              lr.created_at,
              e.employee_code, e.first_name, e.last_name, e.job_title, e.avatar_color,
              d.name AS department_name,
              lt.name AS leave_type, lt.code AS leave_code, lt.color AS leave_color,
              CONCAT(r.first_name, ' ', r.last_name) AS reviewer_name
       FROM leave_requests lr
       JOIN employees e ON e.id = lr.employee_id
       LEFT JOIN departments d ON d.id = e.department_id
       JOIN leave_types lt ON lt.id = lr.leave_type_id
       LEFT JOIN employees r ON r.id = lr.reviewed_by
       ${whereSql}
       ORDER BY FIELD(lr.status, 'pending', 'approved', 'rejected', 'cancelled'), lr.created_at DESC`,
      params
    );

    res.json({ data: rows });
  } catch (err) {
    next(err);
  }
});

// POST /api/leaves — Submit new leave request
router.post('/', authenticate, async (req, res, next) => {
  try {
    const leaveTypeId = Number(req.body.leave_type_id);
    const startDate = req.body.start_date;
    const endDate = req.body.end_date;
    const reason = String(req.body.reason || '').trim();

    if (!leaveTypeId || !isValidDate(startDate) || !isValidDate(endDate) || !reason) {
      return res.status(400).json({ error: 'Leave type, valid dates, and reason are required.' });
    }
    if (endDate < startDate) {
      return res.status(400).json({ error: 'End date cannot be earlier than start date.' });
    }

    const totalDays = calculateBusinessDays(startDate, endDate);
    if (totalDays <= 0) {
      return res.status(400).json({ error: 'Selected date range contains no working days (Mon-Fri).' });
    }

    // Check balance
    const year = Number(startDate.slice(0, 4));
    const [balRows] = await pool.execute(
      `SELECT allocated_days, used_days FROM leave_balances
       WHERE employee_id = ? AND leave_type_id = ? AND year = ?`,
      [req.user.id, leaveTypeId, year]
    );
    if (balRows.length) {
      const remaining = Number(balRows[0].allocated_days) - Number(balRows[0].used_days);
      if (totalDays > remaining) {
        return res.status(400).json({
          error: `Insufficient leave balance. Requested ${totalDays} day(s), remaining ${remaining} day(s).`,
        });
      }
    }

    // Check overlapping pending/approved requests
    const [overlap] = await pool.execute(
      `SELECT id FROM leave_requests
       WHERE employee_id = ? AND status IN ('pending', 'approved')
         AND NOT (end_date < ? OR start_date > ?)`,
      [req.user.id, startDate, endDate]
    );
    if (overlap.length) {
      return res.status(409).json({ error: 'You already have an overlapping leave request for these dates.' });
    }

    const [result] = await pool.execute(
      `INSERT INTO leave_requests (employee_id, leave_type_id, start_date, end_date, total_days, reason, status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
      [req.user.id, leaveTypeId, startDate, endDate, totalDays, reason.slice(0, 500)]
    );

    await recordAudit({
      actorId: req.user.id,
      action: 'CREATE_LEAVE_REQUEST',
      entityType: 'leave_request',
      entityId: result.insertId,
      details: { startDate, endDate, totalDays, leaveTypeId },
      ipAddress: req.ip,
    });

    res.status(201).json({
      id: result.insertId,
      total_days: totalDays,
      message: 'Leave request submitted for review.',
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/leaves/:id/review — Approve or Reject (Admin / HR / Manager)
router.patch('/:id/review', authenticate, authorize('admin', 'hr', 'manager'), async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const id = Number(req.params.id);
    const decision = req.body.status;
    const comment = req.body.comment ? String(req.body.comment).slice(0, 300) : null;

    if (!['approved', 'rejected'].includes(decision)) {
      return res.status(400).json({ error: 'Status must be "approved" or "rejected".' });
    }

    await conn.beginTransaction();

    const [rows] = await conn.execute(
      `SELECT lr.*, e.manager_id, e.department_id
       FROM leave_requests lr
       JOIN employees e ON e.id = lr.employee_id
       WHERE lr.id = ? FOR UPDATE`,
      [id]
    );
    if (!rows.length) {
      await conn.rollback();
      return res.status(404).json({ error: 'Leave request not found.' });
    }

    const request = rows[0];
    if (request.status !== 'pending') {
      await conn.rollback();
      return res.status(400).json({ error: `Request is already ${request.status}.` });
    }

    // Managers cannot approve their own leave or outside their department/reports
    if (req.user.role === 'manager') {
      if (request.employee_id === req.user.id) {
        await conn.rollback();
        return res.status(403).json({ error: 'Managers cannot review their own leave requests.' });
      }
      if (request.manager_id !== req.user.id && request.department_id !== req.user.department_id) {
        await conn.rollback();
        return res.status(403).json({ error: 'You can only review leave requests for your team.' });
      }
    }

    await conn.execute(
      `UPDATE leave_requests
       SET status = ?, reviewed_by = ?, review_comment = ?, reviewed_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [decision, req.user.id, comment, id]
    );

    if (decision === 'approved') {
      const year = Number(String(request.start_date).slice(0, 4));
      await conn.execute(
        `INSERT INTO leave_balances (employee_id, leave_type_id, year, allocated_days, used_days)
         SELECT ?, ?, ?, lt.default_days, ?
         FROM leave_types lt WHERE lt.id = ?
         ON DUPLICATE KEY UPDATE used_days = used_days + ?`,
        [request.employee_id, request.leave_type_id, year, request.total_days, request.leave_type_id, request.total_days]
      );
    }

    await conn.commit();

    await recordAudit({
      actorId: req.user.id,
      action: `LEAVE_${decision.toUpperCase()}`,
      entityType: 'leave_request',
      entityId: id,
      details: { comment },
      ipAddress: req.ip,
    });

    res.json({ message: `Leave request ${decision}.` });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

// PATCH /api/leaves/:id/cancel — Requester cancels pending leave
router.patch('/:id/cancel', authenticate, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.execute('SELECT * FROM leave_requests WHERE id = ?', [id]);
    if (!rows.length) return res.status(404).json({ error: 'Leave request not found.' });

    const reqRow = rows[0];
    if (reqRow.employee_id !== req.user.id && !isPrivileged(req.user.role)) {
      return res.status(403).json({ error: 'You cannot cancel another employee’s leave request.' });
    }
    if (reqRow.status !== 'pending') {
      return res.status(400).json({ error: 'Only pending requests can be cancelled.' });
    }

    await pool.execute("UPDATE leave_requests SET status = 'cancelled' WHERE id = ?", [id]);
    res.json({ message: 'Leave request cancelled.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
