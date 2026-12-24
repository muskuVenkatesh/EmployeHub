# PeopleHub — Employee Management System

A full-stack, production-ready **Employee Management System** for managing employee profiles, attendance, leave requests, departments, and workforce reports with **JWT authentication** and **role-based access control (RBAC)**.

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 18, Vite, React Router, Recharts, Lucide Icons, Nginx |
| **Backend** | Node.js 20, Express, `mysql2/promise`, JWT, `bcryptjs`, Helmet |
| **Database** | MySQL 8.0 (normalized schema with foreign keys & indexes) |
| **Containers** | Docker (multi-stage builds) & Docker Compose |
| **Cloud / DevOps** | AWS ECS Fargate, Amazon ECR, Amazon RDS (MySQL), Secrets Manager, GitHub Actions |

---

## Features

- **Authentication & RBAC** — JWT sign-in, password hashing (`bcryptjs`), password change, account deactivation enforcement, rate-limited auth endpoints, and admin-only security audit logs.
- **Role-Aware Dashboard** — KPI summary cards, one-click clock-in/out banner (Office & Remote), 7-day attendance trend area chart, department headcount bar chart, pending leave preview, and recent hires / personal leave balances.
- **Employee Directory & Profiles** — Search, filter by department/status, paginate, add/edit/deactivate employees, assign managers & roles, view direct reports, attendance history, leave balances, and self-service contact updates.
- **Department Management** — Full CRUD for departments with codes, descriptions, locations, annual budgets (visible to Admin/HR), manager assignment, and live employee counts.
- **Attendance Tracking** — Daily self clock-in/out (Office/Remote with automatic late detection), hour calculation, filterable team/personal attendance logs, and manual entry for Manager/HR/Admin.
- **Leave Management** — Leave types (Annual, Sick, Personal, Parental, Unpaid), annual balance tracking, weekday-only calculation, overlap validation, apply/cancel workflow, and transactional approve/reject review queue.
- **Reports & Analytics** — Headcount & payroll breakdown, role distribution chart, attendance summary, leave utilization report, and **formula-injection-safe CSV exports** (`employees`, `attendance`, `leaves`).

---

## Role-Based Access Control (RBAC) Matrix

| Capability | Admin | HR | Manager | Employee |
| --- | :---: | :---: | :---: | :---: |
| View Dashboard & Clock In/Out | ✅ | ✅ | ✅ | ✅ |
| Browse Employee Directory (basic) | ✅ | ✅ | ✅ | ✅ |
| View Salaries, Private Info & Add/Edit/Deactivate Employees | ✅ | ✅ | — | Own contact only |
| Hard-Delete Employees & Departments | ✅ | — | — | — |
| Create / Edit Departments & Budgets | ✅ | ✅ | — | — |
| View / Record Team Attendance | ✅ All | ✅ All | ✅ Team | Own only |
| Apply / Cancel Own Leave | ✅ | ✅ | ✅ | ✅ |
| Approve / Reject Leave Requests | ✅ All | ✅ All | ✅ Team | — |
| Reports & CSV Exports | ✅ + Payroll | ✅ + Payroll | ✅ Team (no salary) | — |
| System Audit Logs | ✅ | — | — | — |

---

## Demo Accounts (Seeded Automatically)

| Role | Email | Password |
| --- | --- | --- |
| **Admin** | `admin@peoplehub.io` | `Admin@123` |
| **HR Lead** | `hr@peoplehub.io` | `Hr@12345` |
| **Manager** | `manager@peoplehub.io` | `Manager@123` |
| **Employee** | `employee@peoplehub.io` | `Employee@123` |

---

## Quick Start with Docker (Recommended)

```bash
cp .env.example .env
docker compose up --build
```

- **Web App (Nginx + React):** http://localhost
- **REST API Health Check:** http://localhost:5000/api/health
- **MySQL 8:** `localhost:3306` (`peoplehub`)

When the backend starts with `AUTO_INIT_DB=true`, it automatically creates all tables and seeds the 6 departments, 14 employees, 10 weekdays of attendance logs, leave types/balances, and sample leave requests.

---

## Local Development (Without Docker)

### 1. Database
Ensure MySQL 8 is running and create the database:
```bash
mysql -u root -p < database/schema.sql
```

### 2. Backend API
```bash
cd backend
npm install
cp ../.env.example .env   # Update DB_* and JWT_SECRET values
npm run db:init            # Creates tables (if missing) & seeds demo data
npm run dev                # Starts API on http://localhost:5000
```

### 3. Frontend SPA
```bash
cd frontend
npm install
npm run dev                # Starts Vite dev server on http://localhost:5173
```

---

## Project Structure

```text
EmployeHub/
├── docker-compose.yml              # Local full-stack (MySQL + Backend + Frontend)
├── .env.example                    # Environment configuration template
├── database/
│   ├── schema.sql                  # Normalized MySQL 8 schema
│   └── seed.sql                    # Reference SQL seed (departments & leave types)
├── backend/
│   ├── Dockerfile                  # Production Node.js 20 Alpine image (non-root)
│   ├── src/
│   │   ├── index.js                # Express server & /api/health endpoint
│   │   ├── config/                 # Env loader & MySQL2 connection pool
│   │   ├── db/                     # Idempotent schema initializer & demo seeder
│   │   ├── middleware/             # JWT auth, RBAC authorize, error handling
│   │   ├── routes/                 # auth, dashboard, employees, departments, attendance, leaves, reports
│   │   └── utils/                  # Audit logger, formula-safe CSV, date/hour helpers
│   └── tests/utils.test.js         # Built-in Node.js unit tests
├── frontend/
│   ├── Dockerfile                  # Multi-stage Vite build -> Nginx Alpine
│   ├── nginx.conf                  # SPA routing + /api proxy + gzip + security headers
│   └── src/
│       ├── api/client.js           # Fetch client with JWT & CSV download support
│       ├── context/AuthContext.jsx # Auth state & role helpers
│       ├── components/             # Layout, Modal, StatCard, StatusBadge, Toast, ProtectedRoute
│       └── pages/                  # Login, Dashboard, Employees, EmployeeProfile, Departments, Attendance, Leaves, Reports, Settings
├── infra/aws/
│   ├── ARCHITECTURE.md             # Complete AWS ECS Fargate + ECR + RDS guide
│   ├── ecs-task-backend.json       # ECS Fargate backend task definition (Secrets Manager)
│   ├── ecs-task-frontend.json      # ECS Fargate frontend task definition
│   ├── deploy-ecr.sh               # Build & push images to Amazon ECR
│   ├── deploy-ecs.sh               # Register task defs & trigger ECS rolling update
│   └── init-rds.sh                 # Initialize RDS MySQL schema & seed data
└── .github/workflows/deploy.yml    # GitHub Actions CI/CD (Test -> Build -> ECR -> ECS)
```

---

## Deploying to AWS (ECS Fargate + ECR + RDS)

See the full step-by-step architecture and provisioning guide in [infra/aws/ARCHITECTURE.md](infra/aws/ARCHITECTURE.md).

```bash
# 1. Build & push Docker images to ECR
AWS_REGION=us-east-1 ./infra/aws/deploy-ecr.sh

# 2. Initialize RDS MySQL (from VPC / bastion)
DB_HOST="<rds-endpoint>" DB_USER="peoplehub_user" DB_PASSWORD="<secret>" ./infra/aws/init-rds.sh

# 3. Register task definitions & deploy to ECS Fargate
AWS_REGION=us-east-1 ECS_CLUSTER=peoplehub-cluster ./infra/aws/deploy-ecs.sh
```

---

## REST API Summary

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | ALB / ECS / Docker health check (pings MySQL) |
| `POST` | `/api/auth/login` | Public | Sign in and obtain JWT token |
| `GET` | `/api/auth/me` | Authenticated | Current user profile |
| `PUT` | `/api/auth/change-password` | Authenticated | Update own password |
| `GET` | `/api/dashboard` | Authenticated | KPIs, trends, pending leaves, today shift |
| `GET/POST` | `/api/employees` | All / Admin+HR | List/filter employees; create employee |
| `GET/PUT/DELETE` | `/api/employees/:id` | Scoped / Admin+HR | Profile details, update, deactivate/delete |
| `GET/POST/PUT/DELETE` | `/api/departments` | All / Admin+HR / Admin | Department listing and CRUD |
| `GET/POST` | `/api/attendance`, `/check-in`, `/check-out`, `/record` | Scoped / Manager+ | Logs, self clock-in/out, manual entry |
| `GET/POST/PATCH` | `/api/leaves`, `/types`, `/balances`, `/:id/review`, `/:id/cancel` | Scoped / Manager+ | Balances, apply, cancel, approve/reject |
| `GET` | `/api/reports/{headcount,attendance,leaves,export/:type,audit}` | Manager+ / Admin | Analytics, CSV exports, audit logs |

---

## Running Tests

```bash
cd backend && npm test
```
