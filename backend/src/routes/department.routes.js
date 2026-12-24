const express = require('express');
const { pool } = require('../config/db');
const { authenticate, authorize } = require('../middleware/auth');
const { recordAudit } = require('../utils/audit');

const router = express.Router();

// GET /api/departments
router.get('/', authenticate, async (req, res, next) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        d.id, d.name, d.code, d.description, d.budget, d.location, d.manager_id,
        d.created_at, d.updated_at,
        CONCAT(m.first_name, ' ', m.last_name) AS manager_name,
        m.email AS manager_email,
        m.avatar_color AS manager_avatar_color,
        COUNT(e.id) AS employee_count,
        COALESCE(SUM(CASE WHEN e.status = 'active' THEN 1 ELSE 0 END), 0) AS active_count
      FROM departments d
      LEFT JOIN employees m ON m.id = d.manager_id
      LEFT JOIN employees e ON e.department_id = d.id AND e.status IN ('active', 'on_leave')
      GROUP BY d.id
      ORDER BY d.name ASC
    `);
    res.json({ data: rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/departments/:id
router.get('/:id', authenticate, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.execute(
      `SELECT d.*, CONCAT(m.first_name, ' ', m.last_name) AS manager_name
       FROM departments d
       LEFT JOIN employees m ON m.id = d.manager_id
       WHERE d.id = ? LIMIT 1`,
      [id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Department not found.' });

    const [members] = await pool.execute(
      `SELECT id, employee_code, first_name, last_name, email, job_title, role, status, avatar_color
       FROM employees WHERE department_id = ? ORDER BY first_name`,
      [id]
    );

    res.json({ department: rows[0], members });
  } catch (err) {
    next(err);
  }
});

// POST /api/departments (Admin / HR)
router.post('/', authenticate, authorize('admin', 'hr'), async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const code = String(req.body.code || '').trim().toUpperCase();
    const { description = null, budget = 0, location = null, manager_id = null } = req.body;

    if (!name || !code) {
      return res.status(400).json({ error: 'Department name and code are required.' });
    }

    const [result] = await pool.execute(
      `INSERT INTO departments (name, code, description, budget, location, manager_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [name, code, description || null, Number(budget) || 0, location || null, manager_id ? Number(manager_id) : null]
    );

    await recordAudit({
      actorId: req.user.id,
      action: 'CREATE_DEPARTMENT',
      entityType: 'department',
      entityId: result.insertId,
      details: { name, code },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: result.insertId, message: 'Department created successfully.' });
  } catch (err) {
    next(err);
  }
});

// PUT /api/departments/:id (Admin / HR)
router.put('/:id', authenticate, authorize('admin', 'hr'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { name, code, description, budget, location, manager_id } = req.body;

    const [existing] = await pool.execute('SELECT id FROM departments WHERE id = ?', [id]);
    if (!existing.length) return res.status(404).json({ error: 'Department not found.' });

    await pool.execute(
      `UPDATE departments
       SET name = COALESCE(?, name),
           code = COALESCE(?, code),
           description = ?,
           budget = COALESCE(?, budget),
           location = ?,
           manager_id = ?
       WHERE id = ?`,
      [
        name ? String(name).trim() : null,
        code ? String(code).trim().toUpperCase() : null,
        description !== undefined ? description : null,
        budget !== undefined ? Number(budget) || 0 : null,
        location !== undefined ? location : null,
        manager_id ? Number(manager_id) : null,
        id,
      ]
    );

    await recordAudit({
      actorId: req.user.id,
      action: 'UPDATE_DEPARTMENT',
      entityType: 'department',
      entityId: id,
      details: { name, code },
      ipAddress: req.ip,
    });

    res.json({ message: 'Department updated successfully.' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/departments/:id (Admin only)
router.delete('/:id', authenticate, authorize('admin'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [result] = await pool.execute('DELETE FROM departments WHERE id = ?', [id]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Department not found.' });

    await recordAudit({
      actorId: req.user.id,
      action: 'DELETE_DEPARTMENT',
      entityType: 'department',
      entityId: id,
      ipAddress: req.ip,
    });

    res.json({ message: 'Department deleted successfully.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
