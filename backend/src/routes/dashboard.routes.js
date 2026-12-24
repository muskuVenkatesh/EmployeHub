const express = require('express');
const { pool } = require('../config/db');
const { authenticate, isManagerOrAbove } = require('../middleware/auth');
const { todayIso } = require('../utils/dates');

const router = express.Router();

// GET /api/dashboard
router.get('/', authenticate, async (req, res, next) => {
  try {
    const today = todayIso();
    const year = new Date().getUTCFullYear();
    const canSeeOrg = isManagerOrAbove(req.user.role);

    const [[empStats]] = await pool.query(`
      SELECT
        COUNT(*) AS total_employees,
        SUM(status = 'active') AS active_employees,
        SUM(status = 'on_leave') AS on_leave_employees,
        SUM(status = 'inactive' OR status = 'terminated') AS inactive_employees
      FROM employees
    `);

    const [[deptCount]] = await pool.query('SELECT COUNT(*) AS total_departments FROM departments');

    const [[todayAtt]] = await pool.execute(
      `SELECT
        SUM(status IN ('present', 'late', 'remote', 'half_day')) AS present_today,
        SUM(status = 'late') AS late_today,
        SUM(status = 'remote') AS remote_today,
        SUM(status = 'on_leave') AS on_leave_today,
        SUM(status = 'absent') AS absent_today
       FROM attendance
       WHERE work_date = ?`,
      [today]
    );

    let pendingLeaveCount = 0;
    if (canSeeOrg) {
      const [[pl]] = await pool.query(
        "SELECT COUNT(*) AS cnt FROM leave_requests WHERE status = 'pending'"
      );
      pendingLeaveCount = pl.cnt;
    } else {
      const [[pl]] = await pool.execute(
        "SELECT COUNT(*) AS cnt FROM leave_requests WHERE status = 'pending' AND employee_id = ?",
        [req.user.id]
      );
      pendingLeaveCount = pl.cnt;
    }

    // Department headcount breakdown
    const [departmentDistribution] = await pool.query(`
      SELECT d.id, d.name, d.code, COUNT(e.id) AS headcount
      FROM departments d
      LEFT JOIN employees e ON e.department_id = d.id AND e.status IN ('active', 'on_leave')
      GROUP BY d.id, d.name, d.code
      ORDER BY headcount DESC
    `);

    // 7-day attendance trend
    const [attendanceTrend] = await pool.query(`
      SELECT
        work_date,
        SUM(status IN ('present', 'remote', 'half_day')) AS present,
        SUM(status = 'late') AS late,
        SUM(status = 'absent') AS absent,
        SUM(status = 'on_leave') AS on_leave
      FROM attendance
      GROUP BY work_date
      ORDER BY work_date DESC
      LIMIT 7
    `);

    // Pending leave requests preview
    let pendingLeavesQuery = `
      SELECT lr.id, lr.start_date, lr.end_date, lr.total_days, lr.reason, lr.status,
             e.first_name, e.last_name, e.employee_code, e.avatar_color,
             d.name AS department_name, lt.name AS leave_type, lt.color AS leave_color
      FROM leave_requests lr
      JOIN employees e ON e.id = lr.employee_id
      LEFT JOIN departments d ON d.id = e.department_id
      JOIN leave_types lt ON lt.id = lr.leave_type_id
      WHERE lr.status = 'pending'
    `;
    const pendingParams = [];
    if (req.user.role === 'manager') {
      pendingLeavesQuery += ' AND (e.manager_id = ? OR e.department_id = ?)';
      pendingParams.push(req.user.id, req.user.department_id);
    } else if (req.user.role === 'employee') {
      pendingLeavesQuery += ' AND lr.employee_id = ?';
      pendingParams.push(req.user.id);
    }
    pendingLeavesQuery += ' ORDER BY lr.created_at DESC LIMIT 5';
    const [recentPendingLeaves] = await pool.execute(pendingLeavesQuery, pendingParams);

    // Recent hires
    const [recentHires] = await pool.query(`
      SELECT e.id, e.employee_code, e.first_name, e.last_name, e.job_title,
             e.hire_date, e.avatar_color, d.name AS department_name
      FROM employees e
      LEFT JOIN departments d ON d.id = e.department_id
      ORDER BY e.hire_date DESC, e.id DESC
      LIMIT 5
    `);

    // Personal snapshot for logged-in user
    const [[myAttendanceToday]] = await pool.execute(
      'SELECT * FROM attendance WHERE employee_id = ? AND work_date = ? LIMIT 1',
      [req.user.id, today]
    );

    const [myLeaveBalances] = await pool.execute(
      `SELECT lb.allocated_days, lb.used_days,
              (lb.allocated_days - lb.used_days) AS remaining_days,
              lt.name, lt.code, lt.color
       FROM leave_balances lb
       JOIN leave_types lt ON lt.id = lb.leave_type_id
       WHERE lb.employee_id = ? AND lb.year = ?
       ORDER BY lt.id`,
      [req.user.id, year]
    );

    res.json({
      kpis: {
        totalEmployees: Number(empStats.total_employees || 0),
        activeEmployees: Number(empStats.active_employees || 0),
        onLeaveEmployees: Number(empStats.on_leave_employees || 0),
        inactiveEmployees: Number(empStats.inactive_employees || 0),
        totalDepartments: Number(deptCount.total_departments || 0),
        presentToday: Number(todayAtt.present_today || 0),
        lateToday: Number(todayAtt.late_today || 0),
        remoteToday: Number(todayAtt.remote_today || 0),
        absentToday: Number(todayAtt.absent_today || 0),
        pendingLeaves: Number(pendingLeaveCount || 0),
      },
      departmentDistribution,
      attendanceTrend: attendanceTrend.reverse(),
      recentPendingLeaves,
      recentHires,
      myAttendanceToday: myAttendanceToday || null,
      myLeaveBalances,
      today,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
