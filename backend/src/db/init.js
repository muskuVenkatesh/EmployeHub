const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { todayIso } = require('../utils/dates');

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS departments (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    code VARCHAR(20) NOT NULL UNIQUE,
    description VARCHAR(500) NULL,
    budget DECIMAL(14, 2) NOT NULL DEFAULT 0.00,
    location VARCHAR(120) NULL,
    manager_id INT UNSIGNED NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_departments_manager (manager_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS employees (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    employee_code VARCHAR(30) NOT NULL UNIQUE,
    first_name VARCHAR(60) NOT NULL,
    last_name VARCHAR(60) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('admin', 'hr', 'manager', 'employee') NOT NULL DEFAULT 'employee',
    phone VARCHAR(30) NULL,
    job_title VARCHAR(100) NOT NULL,
    department_id INT UNSIGNED NULL,
    manager_id INT UNSIGNED NULL,
    employment_type ENUM('full_time', 'part_time', 'contract', 'intern') NOT NULL DEFAULT 'full_time',
    status ENUM('active', 'on_leave', 'inactive', 'terminated') NOT NULL DEFAULT 'active',
    salary DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    hire_date DATE NOT NULL,
    date_of_birth DATE NULL,
    address VARCHAR(255) NULL,
    emergency_contact VARCHAR(120) NULL,
    avatar_color VARCHAR(20) NOT NULL DEFAULT '#4f46e5',
    last_login_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_employees_department (department_id),
    INDEX idx_employees_manager (manager_id),
    INDEX idx_employees_role (role),
    INDEX idx_employees_status (status),
    CONSTRAINT fk_employees_department
      FOREIGN KEY (department_id) REFERENCES departments(id)
      ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_employees_manager
      FOREIGN KEY (manager_id) REFERENCES employees(id)
      ON DELETE SET NULL ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS attendance (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    employee_id INT UNSIGNED NOT NULL,
    work_date DATE NOT NULL,
    check_in TIME NULL,
    check_out TIME NULL,
    work_hours DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
    status ENUM('present', 'late', 'half_day', 'absent', 'remote', 'on_leave') NOT NULL DEFAULT 'present',
    notes VARCHAR(255) NULL,
    recorded_by INT UNSIGNED NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_attendance_emp_date (employee_id, work_date),
    INDEX idx_attendance_date (work_date),
    INDEX idx_attendance_status (status),
    CONSTRAINT fk_attendance_employee
      FOREIGN KEY (employee_id) REFERENCES employees(id)
      ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_attendance_recorded_by
      FOREIGN KEY (recorded_by) REFERENCES employees(id)
      ON DELETE SET NULL ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS leave_types (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(60) NOT NULL UNIQUE,
    code VARCHAR(20) NOT NULL UNIQUE,
    default_days INT UNSIGNED NOT NULL DEFAULT 12,
    is_paid TINYINT(1) NOT NULL DEFAULT 1,
    color VARCHAR(20) NOT NULL DEFAULT '#0ea5e9',
    description VARCHAR(255) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS leave_balances (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    employee_id INT UNSIGNED NOT NULL,
    leave_type_id INT UNSIGNED NOT NULL,
    year SMALLINT UNSIGNED NOT NULL,
    allocated_days DECIMAL(5, 1) NOT NULL DEFAULT 0.0,
    used_days DECIMAL(5, 1) NOT NULL DEFAULT 0.0,
    UNIQUE KEY uq_leave_balance (employee_id, leave_type_id, year),
    CONSTRAINT fk_lb_employee
      FOREIGN KEY (employee_id) REFERENCES employees(id)
      ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_lb_type
      FOREIGN KEY (leave_type_id) REFERENCES leave_types(id)
      ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS leave_requests (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    employee_id INT UNSIGNED NOT NULL,
    leave_type_id INT UNSIGNED NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    total_days DECIMAL(5, 1) NOT NULL,
    reason VARCHAR(500) NOT NULL,
    status ENUM('pending', 'approved', 'rejected', 'cancelled') NOT NULL DEFAULT 'pending',
    reviewed_by INT UNSIGNED NULL,
    review_comment VARCHAR(300) NULL,
    reviewed_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_leave_req_employee (employee_id),
    INDEX idx_leave_req_status (status),
    INDEX idx_leave_req_dates (start_date, end_date),
    CONSTRAINT fk_lr_employee
      FOREIGN KEY (employee_id) REFERENCES employees(id)
      ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_lr_type
      FOREIGN KEY (leave_type_id) REFERENCES leave_types(id)
      ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_lr_reviewer
      FOREIGN KEY (reviewed_by) REFERENCES employees(id)
      ON DELETE SET NULL ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS audit_logs (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    actor_id INT UNSIGNED NULL,
    action VARCHAR(80) NOT NULL,
    entity_type VARCHAR(50) NOT NULL,
    entity_id VARCHAR(50) NULL,
    details JSON NULL,
    ip_address VARCHAR(64) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_audit_actor (actor_id),
    INDEX idx_audit_entity (entity_type, entity_id),
    INDEX idx_audit_created (created_at),
    CONSTRAINT fk_audit_actor
      FOREIGN KEY (actor_id) REFERENCES employees(id)
      ON DELETE SET NULL ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

async function ensureSchema() {
  for (const sql of SCHEMA_STATEMENTS) {
    await pool.query(sql);
  }
  const [fks] = await pool.query(
    `SELECT CONSTRAINT_NAME
     FROM information_schema.TABLE_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = DATABASE()
       AND TABLE_NAME = 'departments'
       AND CONSTRAINT_NAME = 'fk_departments_manager'`
  );
  if (!fks.length) {
    await pool.query(
      `ALTER TABLE departments
       ADD CONSTRAINT fk_departments_manager
       FOREIGN KEY (manager_id) REFERENCES employees(id)
       ON DELETE SET NULL ON UPDATE CASCADE`
    );
  }
}

function addDays(dateStr, delta) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function getRecentWeekdays(count) {
  const dates = [];
  let cursor = todayIso();
  while (dates.length < count) {
    const day = new Date(`${cursor}T00:00:00Z`).getUTCDay();
    if (day !== 0 && day !== 6) dates.push(cursor);
    cursor = addDays(cursor, -1);
  }
  return dates.reverse();
}

async function seedIfEmpty() {
  const [[{ cnt }]] = await pool.query('SELECT COUNT(*) AS cnt FROM employees');
  if (cnt > 0) {
    console.log(`[DB] Already seeded (${cnt} employees found). Skipping seed.`);
    return;
  }

  console.log('[DB] Seeding PeopleHub demo data...');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1. Departments
    const deptRows = [
      ['Engineering', 'ENG', 'Platform, frontend, backend, and cloud infrastructure teams.', 1250000, 'San Francisco, HQ'],
      ['People & HR', 'HR', 'Talent acquisition, onboarding, employee relations, and payroll.', 420000, 'San Francisco, HQ'],
      ['Product', 'PRD', 'Product strategy, UX research, and design systems.', 580000, 'New York'],
      ['Finance', 'FIN', 'Accounting, FP&A, compliance, and procurement.', 490000, 'New York'],
      ['Sales', 'SLS', 'Enterprise sales, account management, and revenue operations.', 760000, 'Chicago'],
      ['Operations', 'OPS', 'Workplace operations, IT support, and vendor management.', 390000, 'Austin'],
    ];
    for (const d of deptRows) {
      await conn.execute(
        'INSERT INTO departments (name, code, description, budget, location) VALUES (?, ?, ?, ?, ?)',
        d
      );
    }
    const [depts] = await conn.query('SELECT id, code FROM departments');
    const deptId = Object.fromEntries(depts.map((d) => [d.code, d.id]));

    // 2. Password hashes for demo accounts
    const adminHash = await bcrypt.hash('Admin@123', 10);
    const hrHash = await bcrypt.hash('Hr@12345', 10);
    const managerHash = await bcrypt.hash('Manager@123', 10);
    const employeeHash = await bcrypt.hash('Employee@123', 10);

    // 3. Employees
    const empData = [
      ['PH-1001', 'Aarav', 'Mehta', 'admin@peoplehub.io', adminHash, 'admin', '+1-415-555-0101', 'System Administrator', deptId.ENG, null, 'full_time', 'active', 165000, '2021-03-15', '#4f46e5', 'San Francisco, CA', 'Priya Mehta (+1-415-555-0199)'],
      ['PH-1002', 'Sofia', 'Martinez', 'hr@peoplehub.io', hrHash, 'hr', '+1-415-555-0102', 'Head of People & HR', deptId.HR, 1, 'full_time', 'active', 132000, '2021-06-01', '#0d9488', 'San Francisco, CA', 'Carlos Martinez (+1-415-555-0198)'],
      ['PH-1003', 'Liam', 'OConnor', 'manager@peoplehub.io', managerHash, 'manager', '+1-415-555-0103', 'Engineering Manager', deptId.ENG, 1, 'full_time', 'active', 152000, '2021-09-10', '#2563eb', 'Oakland, CA', 'Nora OConnor (+1-415-555-0197)'],
      ['PH-1004', 'Maya', 'Patel', 'employee@peoplehub.io', employeeHash, 'employee', '+1-415-555-0104', 'Senior Software Engineer', deptId.ENG, 3, 'full_time', 'active', 128000, '2022-02-14', '#7c3aed', 'San Jose, CA', 'Rohan Patel (+1-415-555-0196)'],
      ['PH-1005', 'Noah', 'Kim', 'noah.kim@peoplehub.io', employeeHash, 'employee', '+1-415-555-0105', 'DevOps Engineer', deptId.ENG, 3, 'full_time', 'active', 122000, '2022-05-09', '#0891b2', 'Berkeley, CA', 'Grace Kim (+1-415-555-0195)'],
      ['PH-1006', 'Elena', 'Rostova', 'elena.r@peoplehub.io', managerHash, 'manager', '+1-212-555-0106', 'Director of Product', deptId.PRD, 1, 'full_time', 'active', 148000, '2021-11-01', '#db2777', 'Brooklyn, NY', 'Viktor Rostov (+1-212-555-0194)'],
      ['PH-1007', 'Ethan', 'Brooks', 'ethan.b@peoplehub.io', employeeHash, 'employee', '+1-212-555-0107', 'Product Designer', deptId.PRD, 6, 'full_time', 'active', 105000, '2023-01-16', '#ea580c', 'Queens, NY', 'Claire Brooks (+1-212-555-0193)'],
      ['PH-1008', 'Zara', 'Al-Mansoor', 'zara.a@peoplehub.io', managerHash, 'manager', '+1-212-555-0108', 'Finance Controller', deptId.FIN, 1, 'full_time', 'active', 138000, '2022-01-03', '#059669', 'Manhattan, NY', 'Tariq Al-Mansoor (+1-212-555-0192)'],
      ['PH-1009', 'Daniel', 'Rivera', 'daniel.r@peoplehub.io', employeeHash, 'employee', '+1-212-555-0109', 'Financial Analyst', deptId.FIN, 8, 'full_time', 'active', 92000, '2023-04-20', '#ca8a04', 'Jersey City, NJ', 'Lucia Rivera (+1-212-555-0191)'],
      ['PH-1010', 'Hannah', 'Chen', 'hannah.c@peoplehub.io', managerHash, 'manager', '+1-312-555-0110', 'Regional Sales Lead', deptId.SLS, 1, 'full_time', 'active', 124000, '2022-03-07', '#4f46e5', 'Chicago, IL', 'David Chen (+1-312-555-0190)'],
      ['PH-1011', 'Marcus', 'Grant', 'marcus.g@peoplehub.io', employeeHash, 'employee', '+1-312-555-0111', 'Account Executive', deptId.SLS, 10, 'full_time', 'on_leave', 88000, '2023-07-10', '#dc2626', 'Evanston, IL', 'Alicia Grant (+1-312-555-0189)'],
      ['PH-1012', 'Priya', 'Nair', 'priya.n@peoplehub.io', employeeHash, 'hr', '+1-415-555-0112', 'HR Operations Specialist', deptId.HR, 2, 'full_time', 'active', 84000, '2023-09-05', '#16a34a', 'Fremont, CA', 'Kiran Nair (+1-415-555-0188)'],
      ['PH-1013', 'Lucas', 'Bennett', 'lucas.b@peoplehub.io', employeeHash, 'employee', '+1-512-555-0113', 'IT Support Specialist', deptId.OPS, 1, 'part_time', 'active', 64000, '2024-01-08', '#0284c7', 'Austin, TX', 'Rachel Bennett (+1-512-555-0187)'],
      ['PH-1014', 'Chloe', 'Adams', 'chloe.a@peoplehub.io', employeeHash, 'employee', '+1-415-555-0114', 'Frontend Intern', deptId.ENG, 3, 'intern', 'active', 48000, '2026-09-01', '#9333ea', 'San Francisco, CA', 'Mark Adams (+1-415-555-0186)'],
    ];

    for (const e of empData) {
      await conn.execute(
        `INSERT INTO employees
          (employee_code, first_name, last_name, email, password_hash, role, phone, job_title,
           department_id, manager_id, employment_type, status, salary, hire_date, avatar_color,
           address, emergency_contact)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        e
      );
    }

    // Assign department managers
    const [emps] = await conn.query('SELECT id, employee_code FROM employees');
    const empId = Object.fromEntries(emps.map((e) => [e.employee_code, e.id]));
    await conn.execute('UPDATE departments SET manager_id = ? WHERE code = ?', [empId['PH-1003'], 'ENG']);
    await conn.execute('UPDATE departments SET manager_id = ? WHERE code = ?', [empId['PH-1002'], 'HR']);
    await conn.execute('UPDATE departments SET manager_id = ? WHERE code = ?', [empId['PH-1006'], 'PRD']);
    await conn.execute('UPDATE departments SET manager_id = ? WHERE code = ?', [empId['PH-1008'], 'FIN']);
    await conn.execute('UPDATE departments SET manager_id = ? WHERE code = ?', [empId['PH-1010'], 'SLS']);
    await conn.execute('UPDATE departments SET manager_id = ? WHERE code = ?', [empId['PH-1013'], 'OPS']);

    // 4. Leave Types
    const leaveTypes = [
      ['Annual Leave', 'ANN', 20, 1, '#4f46e5', 'Paid annual vacation leave'],
      ['Sick Leave', 'SICK', 12, 1, '#ef4444', 'Medical and health recovery days'],
      ['Personal Leave', 'PER', 5, 1, '#f59e0b', 'Personal or family errands'],
      ['Parental Leave', 'PAR', 30, 1, '#0d9488', 'Maternity, paternity, or adoption leave'],
      ['Unpaid Leave', 'UNP', 15, 0, '#64748b', 'Approved leave without pay'],
    ];
    for (const lt of leaveTypes) {
      await conn.execute(
        'INSERT INTO leave_types (name, code, default_days, is_paid, color, description) VALUES (?, ?, ?, ?, ?, ?)',
        lt
      );
    }
    const [ltRows] = await conn.query('SELECT id, code, default_days FROM leave_types');
    const ltId = Object.fromEntries(ltRows.map((l) => [l.code, l.id]));

    // 5. Leave Balances for current year
    const currentYear = new Date().getUTCFullYear();
    for (const emp of emps) {
      for (const lt of ltRows) {
        await conn.execute(
          `INSERT INTO leave_balances (employee_id, leave_type_id, year, allocated_days, used_days)
           VALUES (?, ?, ?, ?, ?)`,
          [emp.id, lt.id, currentYear, lt.default_days, 0]
        );
      }
    }

    // 6. Attendance history (last 10 weekdays)
    const weekdays = getRecentWeekdays(10);
    for (let dIdx = 0; dIdx < weekdays.length; dIdx += 1) {
      const workDate = weekdays[dIdx];
      for (let eIdx = 0; eIdx < emps.length; eIdx += 1) {
        const emp = emps[eIdx];
        // Leave Marcus on leave for the latest 3 days
        if (emp.employee_code === 'PH-1011' && dIdx >= 7) {
          await conn.execute(
            `INSERT INTO attendance (employee_id, work_date, check_in, check_out, work_hours, status, notes, recorded_by)
             VALUES (?, ?, NULL, NULL, 0, 'on_leave', 'Approved annual leave', ?)`,
            [emp.id, workDate, empId['PH-1002']]
          );
          continue;
        }
        // Leave latest day blank for demo employee so they can click Clock In
        if (emp.employee_code === 'PH-1004' && dIdx === weekdays.length - 1) {
          continue;
        }
        const seedVal = (dIdx * 17 + eIdx * 11) % 20;
        let status = 'present';
        let checkIn = '09:02:00';
        let checkOut = '17:34:00';
        let hours = 8.53;
        if (seedVal === 0 || seedVal === 9) {
          status = 'remote';
          checkIn = '08:55:00';
          checkOut = '17:15:00';
          hours = 8.33;
        } else if (seedVal === 3) {
          status = 'late';
          checkIn = '09:42:00';
          checkOut = '17:50:00';
          hours = 8.13;
        } else if (seedVal === 14) {
          status = 'half_day';
          checkIn = '09:05:00';
          checkOut = '13:20:00';
          hours = 4.25;
        } else if (seedVal === 19) {
          status = 'absent';
          checkIn = null;
          checkOut = null;
          hours = 0;
        }
        await conn.execute(
          `INSERT INTO attendance (employee_id, work_date, check_in, check_out, work_hours, status, notes, recorded_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [emp.id, workDate, checkIn, checkOut, hours, status, null, empId['PH-1002']]
        );
      }
    }

    // 7. Leave Requests (approved, pending, rejected)
    const today = todayIso();
    const requests = [
      {
        code: 'PH-1011', type: 'ANN', start: addDays(today, -2), end: addDays(today, 2), days: 5,
        reason: 'Family vacation trip to Colorado', status: 'approved', reviewer: 'PH-1010', comment: 'Approved. Handover complete.'
      },
      {
        code: 'PH-1004', type: 'SICK', start: addDays(today, -12), end: addDays(today, -11), days: 2,
        reason: 'Flu recovery and doctor checkup', status: 'approved', reviewer: 'PH-1003', comment: 'Get well soon!'
      },
      {
        code: 'PH-1005', type: 'ANN', start: addDays(today, 5), end: addDays(today, 8), days: 4,
        reason: 'Attending sister wedding out of state', status: 'pending', reviewer: null, comment: null
      },
      {
        code: 'PH-1007', type: 'PER', start: addDays(today, 3), end: addDays(today, 3), days: 1,
        reason: 'Home lease signing and utility setup', status: 'pending', reviewer: null, comment: null
      },
      {
        code: 'PH-1009', type: 'ANN', start: addDays(today, 10), end: addDays(today, 12), days: 3,
        reason: 'Long weekend travel break', status: 'pending', reviewer: null, comment: null
      },
      {
        code: 'PH-1013', type: 'UNP', start: addDays(today, -20), end: addDays(today, -19), days: 2,
        reason: 'Extended personal travel', status: 'rejected', reviewer: 'PH-1002', comment: 'Please reschedule around office migration.'
      },
      {
        code: 'PH-1014', type: 'SICK', start: addDays(today, 1), end: addDays(today, 1), days: 1,
        reason: 'Dental procedure appointment', status: 'pending', reviewer: null, comment: null
      },
    ];

    for (const r of requests) {
      await conn.execute(
        `INSERT INTO leave_requests
          (employee_id, leave_type_id, start_date, end_date, total_days, reason, status, reviewed_by, review_comment, reviewed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          empId[r.code],
          ltId[r.type],
          r.start,
          r.end,
          r.days,
          r.reason,
          r.status,
          r.reviewer ? empId[r.reviewer] : null,
          r.comment,
          r.reviewer ? new Date() : null,
        ]
      );
      if (r.status === 'approved') {
        await conn.execute(
          `UPDATE leave_balances
           SET used_days = used_days + ?
           WHERE employee_id = ? AND leave_type_id = ? AND year = ?`,
          [r.days, empId[r.code], ltId[r.type], currentYear]
        );
      }
    }

    // 8. Initial Audit Logs
    await conn.execute(
      `INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, details, ip_address)
       VALUES (?, 'SYSTEM_SEED', 'database', 'peoplehub', ?, '127.0.0.1')`,
      [empId['PH-1001'], JSON.stringify({ employees: empData.length, departments: deptRows.length })]
    );

    await conn.commit();
    console.log('[DB] Seed completed successfully.');
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = {
  ensureSchema,
  seedIfEmpty,
};
