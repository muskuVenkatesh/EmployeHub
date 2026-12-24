const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { pool } = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { recordAudit } = require('../utils/audit');
const { isValidEmail } = require('../utils/dates');

const router = express.Router();

// POST /api/auth/login
router.post('/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!isValidEmail(email) || !password) {
      return res.status(400).json({ error: 'Valid email and password are required.' });
    }

    const [rows] = await pool.execute(
      `SELECT e.id, e.employee_code, e.first_name, e.last_name, e.email, e.password_hash,
              e.role, e.job_title, e.department_id, e.manager_id, e.status, e.avatar_color,
              d.name AS department_name
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       WHERE LOWER(e.email) = ? LIMIT 1`,
      [email]
    );

    if (!rows.length) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = rows[0];
    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (user.status === 'inactive' || user.status === 'terminated') {
      return res.status(403).json({ error: 'Account is deactivated. Contact HR administrator.' });
    }

    await pool.execute('UPDATE employees SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?', [user.id]);

    const token = jwt.sign(
      { sub: user.id, role: user.role, email: user.email },
      config.jwt.secret,
      { expiresIn: config.jwt.expiresIn }
    );

    await recordAudit({
      actorId: user.id,
      action: 'LOGIN',
      entityType: 'auth',
      entityId: user.id,
      ipAddress: req.ip,
    });

    delete user.password_hash;
    res.json({ token, user });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/me
router.get('/me', authenticate, async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT e.id, e.employee_code, e.first_name, e.last_name, e.email, e.role,
              e.phone, e.job_title, e.department_id, e.manager_id, e.employment_type,
              e.status, e.hire_date, e.date_of_birth, e.address, e.emergency_contact,
              e.avatar_color, e.last_login_at, d.name AS department_name,
              CONCAT(m.first_name, ' ', m.last_name) AS manager_name
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN employees m ON m.id = e.manager_id
       WHERE e.id = ? LIMIT 1`,
      [req.user.id]
    );
    res.json({ user: rows[0] });
  } catch (err) {
    next(err);
  }
});

// PUT /api/auth/change-password
router.put('/change-password', authenticate, async (req, res, next) => {
  try {
    const currentPassword = String(req.body.currentPassword || '');
    const newPassword = String(req.body.newPassword || '');

    if (!currentPassword || newPassword.length < 8) {
      return res.status(400).json({ error: 'Current password and a new password (min 8 characters) are required.' });
    }

    const [rows] = await pool.execute('SELECT password_hash FROM employees WHERE id = ?', [req.user.id]);
    const valid = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!valid) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await pool.execute('UPDATE employees SET password_hash = ? WHERE id = ?', [newHash, req.user.id]);

    await recordAudit({
      actorId: req.user.id,
      action: 'CHANGE_PASSWORD',
      entityType: 'employee',
      entityId: req.user.id,
      ipAddress: req.ip,
    });

    res.json({ message: 'Password updated successfully.' });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/logout
router.post('/logout', authenticate, async (req, res) => {
  await recordAudit({
    actorId: req.user.id,
    action: 'LOGOUT',
    entityType: 'auth',
    entityId: req.user.id,
    ipAddress: req.ip,
  });
  res.json({ message: 'Signed out successfully.' });
});

module.exports = router;
