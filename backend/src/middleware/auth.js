const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { pool } = require('../config/db');

/**
 * Verifies the Bearer JWT token and loads the fresh user record from MySQL
 * so deactivated users or changed roles take effect immediately.
 */
async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return res.status(401).json({ error: 'Missing authentication token.' });
    }

    const payload = jwt.verify(token, config.jwt.secret);
    const [rows] = await pool.execute(
      `SELECT e.id, e.employee_code, e.first_name, e.last_name, e.email, e.role,
              e.job_title, e.department_id, e.manager_id, e.status, e.avatar_color,
              d.name AS department_name
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       WHERE e.id = ? LIMIT 1`,
      [payload.sub]
    );

    if (!rows.length) {
      return res.status(401).json({ error: 'Account no longer exists.' });
    }

    const user = rows[0];
    if (user.status === 'inactive' || user.status === 'terminated') {
      return res.status(403).json({ error: 'Your account is deactivated. Contact HR.' });
    }

    req.user = user;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    }
    if (err.name === 'JsonWebTokenError') {
      return res.status(401).json({ error: 'Invalid authentication token.' });
    }
    next(err);
  }
}

/**
 * Role-Based Access Control middleware.
 * Roles: 'admin' | 'hr' | 'manager' | 'employee'
 */
function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Access denied. Required role: ${allowedRoles.join(', ')}.`,
      });
    }
    next();
  };
}

function isPrivileged(role) {
  return role === 'admin' || role === 'hr';
}

function isManagerOrAbove(role) {
  return role === 'admin' || role === 'hr' || role === 'manager';
}

module.exports = {
  authenticate,
  authorize,
  isPrivileged,
  isManagerOrAbove,
};
