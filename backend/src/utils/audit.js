const { pool } = require('../config/db');

async function recordAudit({ actorId, action, entityType, entityId = null, details = null, ipAddress = null }) {
  try {
    await pool.execute(
      `INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, details, ip_address)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        actorId || null,
        action,
        entityType,
        entityId !== null ? String(entityId) : null,
        details ? JSON.stringify(details) : null,
        ipAddress || null,
      ]
    );
  } catch (err) {
    console.warn('[Audit] Failed to record audit log:', err.message);
  }
}

module.exports = { recordAudit };
