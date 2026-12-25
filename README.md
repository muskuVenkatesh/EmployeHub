# PeopleHub (EmployeHub) — Employee Management System

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Architecture Diagram](#2-architecture-diagram)
3. [Application and Deployment Flow](#3-application-and-deployment-flow)
4. [AWS Services and Their Configurations](#4-aws-services-and-their-configurations)
5. [Screenshots Index](#5-screenshots-index)
6. [CI/CD Pipeline Workflow](#6-cicd-pipeline-workflow)
7. [How to Access the Application](#7-how-to-access-the-application)
8. [Troubleshooting and Common Issues](#8-troubleshooting-and-common-issues)
9. [Security Notes & Best Practices](#9-security-notes--best-practices)
10. [Local Development & AWS Cleanup](#10-local-development--aws-cleanup)

---

## 1. Project Overview

**PeopleHub (`EmployeHub`)** is a full-stack Employee Management System for managing employee profiles, departments, daily attendance, leave requests, and workforce reports. It supports **JWT authentication** and **role-based access control (RBAC)** for four roles: `admin`, `hr`, `manager`, and `employee`.

### What This Project Achieves

- Runs a containerized **React + Nginx** frontend and **Node.js + Express** backend on **Amazon ECS (EC2 launch type)** in **`ap-south-2` (Asia Pacific — Hyderabad)**.
- Stores all application data in **Amazon RDS (MySQL 8.4.13)** isolated inside **private subnets** with no direct internet access.
- Exposes both frontend and backend through a single **Application Load Balancer (`employehub-alb`)** URL so browsers never run into CORS issues.
- Automates testing, Docker builds, smoke tests, image pushes to **Amazon ECR**, and **Amazon ECS** redeployments via **GitHub Actions** running on an **EC2 self-hosted runner**.
- Authenticates GitHub Actions to AWS with **OIDC temporary credentials** instead of storing long-lived AWS access keys in GitHub.

### Technology Stack

| Layer | Technologies Used |
| --- | --- |
| **Frontend** | React 18, Vite 6, React Router 6, Recharts, Lucide React, Nginx 1.27 Alpine |
| **Backend** | Node.js 20 Alpine, Express 4, `mysql2/promise`, JWT, `bcryptjs`, Helmet, `express-rate-limit`, Morgan |
| **Database** | Amazon RDS MySQL Community `8.4.13` (database: `peoplehub`, 7 tables) |
| **Containers** | Docker (multi-stage build for frontend, non-root `USER node` for backend) |
| **CI/CD** | GitHub, GitHub Actions (`.github/workflows/deploy.yml`), EC2 self-hosted runner, AWS IAM OIDC |
| **AWS Cloud (`ap-south-2`)** | VPC, Subnets, Route Tables, Internet Gateway, Security Groups, IAM, EC2, ECR, ECS, ALB, RDS, SSM Parameter Store & Session Manager, CloudWatch Logs |

### Demo Login Accounts (Seeded via `npm run db:init`)

| Role | Email | Password |
| --- | --- | --- |
| **Admin** | `admin@peoplehub.io` | `Admin@123` |
| **HR Lead** | `hr@peoplehub.io` | `Hr@12345` |
| **Manager** | `manager@peoplehub.io` | `Manager@123` |
| **Employee** | `employee@peoplehub.io` | `Employee@123` |

---

## 2. Architecture Diagram

### Complete AWS Runtime & Deployment Architecture (`ap-south-2`)

![PeopleHub Complete AWS Architecture](docs/aws-architecture.png)

### Simple Explanation of the Architecture

Think of the system as **three clear layers** working together inside AWS region **`ap-south-2` (Hyderabad)**:

1. **Managed AWS Control Plane (HTTPS `:443`):** Services that manage security, container images, deployments, configuration, and logs without running your own servers:
   - **IAM OIDC Provider & Roles** authenticate GitHub Actions, EC2, and ECS tasks without permanent access keys.
   - **Amazon ECR** stores versioned Docker images (`employehub-backend` and `employehub-frontend`).
   - **Amazon ECS** decides which containers should run and keeps them updated.
   - **SSM Parameter Store** supplies database and JWT configuration values to the backend at container startup.
   - **CloudWatch Logs** collects container logs so issues are easy to inspect.

2. **Public Tier (Inside `employehub-vpc` Public Subnets):** Resources that handle incoming web traffic and CI/CD builds:
   - **Application Load Balancer (`employehub-alb`)** is the single public doorway on HTTP port **`80`**. It sends `/api/*` requests to the backend and everything else (`/*`) to the frontend.
   - **EC2 Host (`i-07ec17eb3e8de4bd7`, `t3.medium`)** runs three things: the **GitHub Actions self-hosted runner** (builds & pushes images), the **Amazon ECS Agent** (manages containers), and both live **Docker containers** — Nginx frontend (`:80`) and Express backend (`:5000`).

3. **Private Tier (Inside `employehub-vpc` Private Subnets — No Internet):**
   - **Amazon RDS MySQL (`database-1`)** holds the `peoplehub` database. Its Internet access gateway is **Disabled**, and its Security Group (`employehub-rds-sg`) allows TCP port **`3306`** only from the EC2/container tier (`employehub-ecs-ec2-sg`).

> **Note on diagram labels:** The diagram image uses the logical label `employehub-db` (`MySQL 8.0`) and `t3.micro` from the initial blueprint. In the actual AWS account (shown in the screenshots below), the EC2 instance is **`t3.medium`** and the RDS instance identifier is **`database-1`** running **MySQL Community `8.4.13`** on **`db.m6gd.large`**.

---

## 3. Application and Deployment Flow

There are two flows to understand: **how code gets deployed** and **how end users interact with the running app**.

### A. From GitHub Push to Live Deployment

1. **Developer pushes code:** Changes are committed and pushed to the `main` branch of `muskuVenkatesh/EmployeHub`.
2. **GitHub Actions triggers:** GitHub detects the `push` on `main` and starts [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). *(Pull requests do **not** trigger this workflow to protect the self-hosted runner on a public repo.)*
3. **EC2 runner picks up the job:** Because the job sets `runs-on: self-hosted`, GitHub hands it to the runner service on EC2 (`i-07ec17eb3e8de4bd7`), which polls GitHub over outbound HTTPS (`443`).
4. **Checkout & unit tests:** The runner checks out the repo (`actions/checkout@v4`) and runs backend unit tests (`npm test`) inside a temporary `node:20-alpine` Docker container.
5. **Passwordless AWS login (OIDC):** GitHub Actions exchanges a signed OIDC token for short-lived AWS credentials by assuming `AWS_DEPLOY_ROLE_ARN` (`github-actions-employehub-role`), then logs Docker into **Amazon ECR**.
6. **Build Docker images:** The runner builds `backend/Dockerfile` (`employehub-backend`) and `frontend/Dockerfile` (`employehub-frontend` with `--build-arg VITE_API_URL=/api`), tagging each with both `:<github.sha>` and `:latest`.
7. **Smoke test:** Before pushing anything, the runner launches the new frontend image as a temporary container (`smoke-fe`) on port **`8080`** (so it never collides with live port `80`), verifies `http://localhost:8080/healthz` responds with `200 OK`, and removes the test container.
8. **Push to Amazon ECR:** Both verified images (`:<sha>` and `:latest`) are pushed to their private ECR repositories in `ap-south-2`.
9. **Trigger ECS rolling replacement:** For each service (`employehub-backend-svc` and `employehub-frontend-svc`), the workflow runs `aws ecs describe-services`. If the service is `ACTIVE`, it runs `aws ecs update-service --force-new-deployment`.
10. **Container restart & cleanup:** The ECS Agent stops the old task (`Min 0% / Max 100%` so ports and memory free up on the single EC2 host), pulls the latest image from ECR, injects `/employehub/prod/*` values from SSM Parameter Store, starts the new container, and registers it with the ALB. Finally, `docker image prune -f` cleans up dangling layers.

### B. How a User Request Travels Through the App

1. A user opens **`http://employehub-alb-1581871956.ap-south-2.elb.amazonaws.com`** in their browser.
2. The request enters **`employehub-alb`** on port **`80`** (protected by `employehub-alb-sg`).
3. **Static UI requests (`/*`):** The ALB default rule forwards traffic to the frontend target group (`employehub-fe-tg`) → **Nginx container (`:80`)**, which serves the built React app and responds to `/healthz`.
4. **API requests (`/api/*`):** Because the frontend is built with `VITE_API_URL=/api`, browser calls like `/api/auth/login` or `/api/dashboard` go to the same ALB hostname. The ALB `/api/*` rule forwards them to the backend target group (`employehub-be-tg`) → **Node.js Express container (`:5000`)**.
5. **Database queries:** The Express backend verifies the JWT token, runs parameterized SQL queries over TCP port **`3306`** (with TLS, `DB_SSL=true`) to **RDS (`database-1`, database `peoplehub`)** inside the private subnets, and returns JSON back through the ALB to the browser.

> **One-time database setup:** Table creation and demo data seeding (`npm run db:init`) are **not** run inside the CI/CD pipeline. In production, `AUTO_INIT_DB=false`, and the database is initialized manually once from EC2 using a temporary `node:20-alpine` container.

---

## 4. AWS Services and Their Configurations

All AWS resources below are deployed in **`ap-south-2` (Asia Pacific — Hyderabad)**.

---

### 4.1 Amazon VPC, Subnets, Route Tables & Security Groups

- **Purpose:** Provides an isolated private network (`employehub-vpc`) so the web tier can accept public traffic while the MySQL database remains completely unreachable from the internet.
- **How It Connects:** Forms the network boundary for the ALB, EC2 host, ECS containers, and RDS database. Traffic follows a strict firewall chain:
  `Internet (:80)` → **`employehub-alb-sg`** → **`employehub-ecs-ec2-sg` (`:80`, `:5000`)** → **`employehub-rds-sg` (`:3306`)**.

#### VPC (`employehub-vpc`)
- **VPC ID:** `vpc-008a2d9e28d95c700`
- **IPv4 CIDR:** `10.0.0.0/16`
- **DNS hostnames / DNS resolution:** Both `Enabled`
- **Main route table:** `rtb-03267e4c8851d1a1f`
- **Main network ACL:** `acl-0050e1e469dc2d922`
- **Default VPC:** `No` (4 subnets, 4 route tables, no NAT Gateway to save cost)

![VPC employehub-vpc Details](docs/Screenshot%202026-12-25%20at%2012.24.17%E2%80%AFAM.png)

#### Subnets (2 Public + 2 Private across 2 Availability Zones)
- **Public Subnets** (used by `employehub-alb` across both AZs and EC2 in `ap-south-2a`):
  - `employehub-subnet-public1-ap-south-2a` (`subnet-03a40a44cc3c3b268`)
  - `employehub-subnet-public2-ap-south-2b` (`subnet-04dc6e1b88e403019`)
- **Private Subnets** (used exclusively by RDS `employehub-rds-subnet-group`):
  - `employehub-subnet-private1-ap-south-2a` (`subnet-0e7cf297d34048559`, `10.0.128.0/20`)
  - `employehub-subnet-private2-ap-south-2b` (`subnet-0c24301a5b920ecdd`, `10.0.144.0/20`)

*(Note: the default VPC subnet `subnet-0fc0e2f9febc485c9` in `vpc-096550fe1123724cc` is unrelated to this project.)*

![VPC Subnets List](docs/Screenshot%202026-12-25%20at%2012.24.24%E2%80%AFAM.png)

#### Route Tables
- **`employehub-rtb-public` (`rtb-0ae9c9797f3c53bec`):** Explicitly associated with both public subnets (`2 subnets`); routes `0.0.0.0/0` to the Internet Gateway.
- **`employehub-rtb-private1-ap-south-2a` (`rtb-0e1aa3b96dc173f47`):** Associated with `subnet-0e7cf297d34048559` (local VPC route only).
- **`employehub-rtb-private2-ap-south-2b` (`rtb-00f381910981b5c09`):** Associated with `subnet-0c24301a5b920ecdd` (local VPC route only).

![VPC Route Tables](docs/Screenshot%202026-12-25%20at%2012.24.28%E2%80%AFAM.png)

#### Security Groups (No SSH Port `22` Opened)
| Security Group Name | ID | Purpose & Inbound Rule |
| --- | --- | --- |
| `employehub-alb-sg` | `sg-0e21e2ac3e9ed20df` | Public Load Balancer — allows HTTP (`80`) from `0.0.0.0/0` |
| `employehub-ecs-ec2-sg` | `sg-0b769d317c9c47925` | EC2 & Containers — allows HTTP (`80`) and TCP (`5000`) **only** from `employehub-alb-sg` |
| `employehub-rds-sg` | `sg-00010288ec74f3f74` | RDS MySQL — allows TCP (`3306`) **only** from `employehub-ecs-ec2-sg` |

![VPC Security Groups](docs/Screenshot%202026-12-25%20at%2012.24.35%E2%80%AFAM.png)

---

### 4.2 AWS IAM Roles & OIDC Identity Provider

- **Purpose:** Grants least-privilege, temporary permissions to EC2, ECS tasks, and GitHub Actions without storing AWS access keys or passwords in code or on the server.
- **How It Connects:**
  - `ecsInstanceRole` is attached to the EC2 host (`employehub-ecs-host`) so it can join `employehub-cluster` and allow browser-based **SSM Session Manager** access.
  - `ecsTaskExecutionRole` is assumed by the ECS Agent (`ecs-tasks.amazonaws.com`) to pull images from ECR, push logs to CloudWatch, and read `/employehub/prod/*` from SSM Parameter Store.
  - `github-actions-employehub-role` is assumed by GitHub Actions over **OIDC** (`token.actions.githubusercontent.com`) via the `AWS_DEPLOY_ROLE_ARN` GitHub secret.

#### `ecsInstanceRole`
- **Policies attached (2):**
  - `AmazonEC2ContainerServiceforEC2Role` (register EC2 in ECS & manage containers)
  - `AmazonSSMManagedInstanceCore` (enable keyless **Session Manager** terminal access)

![IAM Role ecsInstanceRole](docs/Screenshot%202026-12-25%20at%2012.25.16%E2%80%AFAM.png)

#### `ecsTaskExecutionRole`
- **Policies attached (3):**
  - `AmazonECSTaskExecutionRolePolicy` (pull ECR images & write CloudWatch logs)
  - `AmazonEC2ContainerServiceRole` (attached in current configuration)
  - Inline policy `EmployeHubReadSSMParams` (grants `ssm:GetParameter` / `ssm:GetParameters` on `/employehub/prod/*`)

![IAM Role ecsTaskExecutionRole](docs/Screenshot%202026-12-25%20at%2012.25.39%E2%80%AFAM.png)

---

### 4.3 Amazon EC2 & GitHub Actions Self-Hosted Runner

- **Purpose:** Provides the Linux compute server that runs the **GitHub Actions self-hosted runner**, builds Docker images, performs smoke tests, runs one-time database seeding, and hosts both ECS containers.
- **Configuration:**
  - **Instance ID:** `i-07ec17eb3e8de4bd7`
  - **Instance Type:** `t3.medium` (State: `Running`)
  - **VPC / Subnet:** `employehub-vpc` / `employehub-subnet-public1-ap-south-2a` (`subnet-03a40a44cc3c3b268`, AZ `ap-south-2a`)
  - **Private IPv4:** `10.0.10.61` (`ip-10-0-10-61.ap-south-2.compute.internal`)
  - **Public IPv4:** `18.61.231.68` (auto-assigned)
  - **IAM Instance Profile:** `ecsInstanceRole`
  - **Security Group:** `employehub-ecs-ec2-sg` (`sg-0b769d317c9c47925`)
  - **IMDSv2:** `Required` (protects instance metadata)
  - **SSH Key Pair:** None — managed via **AWS Systems Manager Session Manager**
- **How It Connects:** Polls GitHub outbound over HTTPS (`443`), pushes images to ECR, communicates with ECS/SSM/CloudWatch over HTTPS (`443`), receives ALB traffic on `:80` and `:5000`, and connects privately to RDS on `:3306`.

![EC2 Instance Summary](docs/Screenshot%202026-12-25%20at%2012.32.58%E2%80%AFAM.png)

#### GitHub Actions Self-Hosted Runner Service
Installed on the EC2 host as a `systemd` service (`actions.runner.muskuVenkatesh-EmployeHub.employehub.service`) running as `ec2-user` with Docker permissions:

![GitHub Actions Self-Hosted Runner Active](docs/Screenshot%202026-12-24%20at%205.29.44%E2%80%AFPM.png)

---

### 4.4 Amazon RDS (MySQL Community `8.4.13`)

- **Purpose:** Managed relational database storing employees, departments, attendance records, leave types, leave balances, leave requests, and audit logs safely outside ephemeral containers.
- **Configuration:**
  - **DB Identifier:** `database-1`
  - **Endpoint:** `database-1.cdmaom4ui7s0.ap-south-2.rds.amazonaws.com`
  - **Engine & Version:** MySQL Community **`8.4.13`**
  - **Instance Class:** `db.m6gd.large` *(Note: if you intended to stay on Free Tier, consider resizing to `db.t3.micro` or `db.t4g.micro`.)*
  - **Availability Zone:** `ap-south-2a`
  - **Database Name:** `peoplehub`
  - **Master Username:** `admin`
  - **Port:** `3306`
  - **Internet Access Gateway:** `Disabled` (private only)
  - **Security Group:** `employehub-rds-sg` (`sg-00010288ec74f3f74`)
- **How It Connects:** Only resources carrying `employehub-ecs-ec2-sg` (the Express backend container and temporary EC2 setup containers) can connect on TCP port `3306`.

![RDS Database Instance database-1](docs/Screenshot%202026-12-25%20at%2012.29.04%E2%80%AFAM.png)

#### RDS DB Subnet Group (`employehub-rds-subnet-group`)
Ensures RDS is placed strictly in the two private subnets (`10.0.128.0/20` in `ap-south-2a` and `10.0.144.0/20` in `ap-south-2b`) with no internet route:

![RDS Subnet Group Private Subnets](docs/Screenshot%202026-12-25%20at%2012.29.14%E2%80%AFAM.png)

#### Connectivity Check & One-Time Database Initialization (from EC2 Session Manager)
1. **Verify port `3306` reachability and MySQL version (`8.4.13`):**

![RDS Port 3306 Connectivity and Version Check](docs/Screenshot%202026-12-24%20at%205.32.27%E2%80%AFPM.png)

2. **Initialize schema and seed demo data using a temporary `node:20-alpine` Docker container (`npm run db:init`):**

![RDS Seed Execution via Docker](docs/Screenshot%202026-12-24%20at%205.37.08%E2%80%AFPM.png)

3. **Confirm all 7 tables and seeded demo employee accounts (`PH-1001` to `PH-1005`):**
   - Tables created: `attendance`, `audit_logs`, `departments`, `employees`, `leave_balances`, `leave_requests`, `leave_types`.

![RDS Tables and Sample Employees](docs/Screenshot%202026-12-24%20at%205.37.10%E2%80%AFPM.png)

---

### 4.5 AWS Systems Manager (Parameter Store & Session Manager)

- **Purpose:**
  - **Parameter Store** centralizes environment configuration and secrets outside GitHub and Docker images.
  - **Session Manager** provides keyless, audited browser terminal access to EC2 (eliminating SSH port `22`).
- **Configuration (Standard Tier, `/employehub/prod/*`):**
  | Parameter Name | Type (Current) | Data Type | Used By |
  | --- | --- | --- | --- |
  | `/employehub/prod/DB_HOST` | `String` | `hostname` | Backend `DB_HOST` (`valueFrom`) |
  | `/employehub/prod/DB_USER` | `String` | `text` | Backend `DB_USER` (`valueFrom`) |
  | `/employehub/prod/DB_PASSWORD` | `String` | `integer` | Backend `DB_PASSWORD` (`valueFrom`) |
  | `/employehub/prod/JWT_SECRET` | `String` | `text` | Backend `JWT_SECRET` (`valueFrom`) |
- **How It Connects:** At task startup, the ECS Agent uses `ecsTaskExecutionRole` to fetch these four parameters over HTTPS (`443`) and inject them as environment variables into the backend container.

> **Security improvement recommended:** Switch `/employehub/prod/DB_PASSWORD` and `/employehub/prod/JWT_SECRET` from `String` to **`SecureString`** (KMS-encrypted at rest) and change `DB_PASSWORD` data type from `integer` to `text`.

![SSM Parameter Store Parameters](docs/Screenshot%202026-12-25%20at%2012.30.03%E2%80%AFAM.png)

---

### 4.6 Amazon ECR (Elastic Container Registry)

- **Purpose:** Private Docker image registry inside AWS storing versioned images for both services.
- **Configuration:**
  | Repository Name | URI | Tag Mutability | Encryption |
  | --- | --- | --- | --- |
  | `employehub-backend` | `022278165851.dkr.ecr.ap-south-2.amazonaws.com/employehub-backend` | `Mutable` | `AES-256` |
  | `employehub-frontend` | `022278165851.dkr.ecr.ap-south-2.amazonaws.com/employehub-frontend` | `Mutable` | `AES-256` |
- **How It Connects:**
  - Receives `docker push` (tagged `:<git-sha>` and `:latest`) from the GitHub Actions runner using `github-actions-employehub-role`.
  - Serves `docker pull` requests to the ECS Agent using `ecsTaskExecutionRole`.

![Amazon ECR Private Repositories](docs/Screenshot%202026-12-25%20at%2012.31.40%E2%80%AFAM.png)

---

### 4.7 Application Load Balancer (`employehub-alb`)

- **Purpose:** Single public HTTP entry point distributing traffic between the frontend and backend containers and monitoring target health.
- **Configuration:**
  - **Name / Type:** `employehub-alb` (`Application`, `Internet-facing`, `IPv4`)
  - **DNS Name:** `employehub-alb-1581871956.ap-south-2.elb.amazonaws.com`
  - **VPC:** `vpc-008a2d9e28d95c700` (`employehub-vpc`)
  - **Subnets (2 AZs):** `subnet-03a40a44cc3c3b268` (`ap-south-2a`) and `subnet-04dc6e1b88e403019` (`ap-south-2b`)
  - **Security Group:** `employehub-alb-sg` (`sg-0e21e2ac3e9ed20df`)
  - **Listener (`HTTP:80`) & Target Groups:**
    - Priority `1` — Path **`/api/*`** → `employehub-be-tg` (`HTTP:5000`, health check `/api/health`)
    - Default — Path **`/*`** → `employehub-fe-tg` (`HTTP:80`, health check `/healthz`)
- **How It Connects:** Accepts internet traffic on port `80` and forwards it to the registered EC2 container instance over `employehub-ecs-ec2-sg`. Because both UI and API share the same ALB DNS name, `location /api/` is commented out in [`frontend/nginx.conf`](frontend/nginx.conf).

![Application Load Balancer employehub-alb](docs/Screenshot%202026-12-25%20at%2012.34.01%E2%80%AFAM.png)

---

### 4.8 Amazon ECS (Cluster, Task Definitions & Services)

- **Purpose:** Orchestrates the Docker containers on the EC2 host, automatically restarts failed tasks, pulls updated images from ECR, injects SSM parameters, and registers running ports with the ALB.
- **How It Connects:** Reads cluster binding from `/etc/ecs/ecs.config` on EC2, pulls images from ECR, fetches secrets from SSM, streams logs to CloudWatch (`/ecs/employehub-backend` and `/ecs/employehub-frontend`), and updates ALB target groups.

#### Task Definitions (Both `Active`, EC2 Launch Type)
- **`employehub-backend` (latest deployment uses revision `:3`):**
  - Port `5000:5000`, `bridge` mode, execution role `ecsTaskExecutionRole`, non-root `USER node`.
  - Plain environment variables: `NODE_ENV=production`, `PORT=5000`, `DB_PORT=3306`, `DB_NAME=peoplehub`, `DB_SSL=true`, `AUTO_INIT_DB=false`, `JWT_EXPIRES_IN=8h`.
  - Secrets (`valueFrom` SSM): `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `JWT_SECRET`.
- **`employehub-frontend`:**
  - Port `80:80`, `bridge` mode, execution role `ecsTaskExecutionRole`, multi-stage `node:20-alpine` → `nginx:1.27-alpine` build with `/healthz`.

![ECS Task Definitions](docs/Screenshot%202026-12-25%20at%2012.35.58%E2%80%AFAM.png)

#### Cluster (`employehub-cluster`) & Services
- **Services (2 `Active`, `Replica`, launch type `EC2`):**
  - `employehub-backend-svc` → linked to `employehub-be-tg` (`:5000`)
  - `employehub-frontend-svc` → linked to `employehub-fe-tg` (`:80`)
- Deployment setting: **Min healthy `0%` / Max `100%`** so the old task stops before starting the new task on the single EC2 host.

*(Note: this cluster screenshot shows `0 running | 0 pending` captured at a moment when the container instance/tasks were not registered; when running live, both services show `1/1 Running`.)*

![ECS Cluster and Services](docs/Screenshot%202026-12-25%20at%2012.36.04%E2%80%AFAM.png)

#### Service Deployment Timeline (`employehub-backend-svc`)
Shows `employehub-backend:3` deploying with old task drain completed (`All old tasks have stopped`) and the ECS event while fetching secret data from SSM Parameter Store:

![ECS Service Deployment Timeline](docs/Screenshot%202026-12-24%20at%2011.33.37%E2%80%AFPM.png)

---

### 4.9 Amazon CloudWatch Logs

- **Purpose:** Captures container `stdout` / `stderr` logs centrally so backend startup errors, database connection issues, and Nginx logs can be inspected without logging into EC2.
- **Configuration:** Configured via the `awslogs` driver in the ECS task definitions:
  - `/ecs/employehub-backend`
  - `/ecs/employehub-frontend`
- **How It Connects:** The ECS Agent streams container logs over HTTPS (`443`) using `ecsTaskExecutionRole`.

---

## 5. Screenshots Index

Every screenshot in `docs/` is embedded directly inside its matching section above (nothing is duplicated in one gallery). Use this quick index to jump straight to any service screenshot:

| # | AWS Service / Component | File in `docs/` | Embedded In |
| --- | --- | --- | --- |
| 1 | Complete AWS Architecture Diagram | `aws-architecture.png` | [Section 2](#2-architecture-diagram) |
| 2 | CI/CD Pipeline Diagram | `architecture.png` | [Section 2](#2-architecture-diagram) |
| 3 | VPC (`employehub-vpc`) | `Screenshot 2026-12-25 at 12.24.17 AM.png` | [Section 4.1](#41-amazon-vpc-subnets-route-tables--security-groups) |
| 4 | Subnets (Public & Private) | `Screenshot 2026-12-25 at 12.24.24 AM.png` | [Section 4.1](#41-amazon-vpc-subnets-route-tables--security-groups) |
| 5 | Route Tables | `Screenshot 2026-12-25 at 12.24.28 AM.png` | [Section 4.1](#41-amazon-vpc-subnets-route-tables--security-groups) |
| 6 | Security Groups | `Screenshot 2026-12-25 at 12.24.35 AM.png` | [Section 4.1](#41-amazon-vpc-subnets-route-tables--security-groups) |
| 7 | IAM Role: `ecsInstanceRole` | `Screenshot 2026-12-25 at 12.25.16 AM.png` | [Section 4.2](#42-aws-iam-roles--oidc-identity-provider) |
| 8 | IAM Role: `ecsTaskExecutionRole` | `Screenshot 2026-12-25 at 12.25.39 AM.png` | [Section 4.2](#42-aws-iam-roles--oidc-identity-provider) |
| 9 | EC2 Instance (`i-07ec17eb3e8de4bd7`) | `Screenshot 2026-12-25 at 12.32.58 AM.png` | [Section 4.3](#43-amazon-ec2--github-actions-self-hosted-runner) |
| 10 | GitHub Self-Hosted Runner (`systemd`) | `Screenshot 2026-12-24 at 5.29.44 PM.png` | [Section 4.3](#43-amazon-ec2--github-actions-self-hosted-runner) |
| 11 | RDS MySQL Instance (`database-1`) | `Screenshot 2026-12-25 at 12.29.04 AM.png` | [Section 4.4](#44-amazon-rds-mysql-community-8413) |
| 12 | RDS Subnet Group (`employehub-rds-subnet-group`) | `Screenshot 2026-12-25 at 12.29.14 AM.png` | [Section 4.4](#44-amazon-rds-mysql-community-8413) |
| 13 | RDS Port `3306` & Version Check | `Screenshot 2026-12-24 at 5.32.27 PM.png` | [Section 4.4](#44-amazon-rds-mysql-community-8413) |
| 14 | RDS Seed Execution (`npm run db:init`) | `Screenshot 2026-12-24 at 5.37.08 PM.png` | [Section 4.4](#44-amazon-rds-mysql-community-8413) |
| 15 | RDS Tables & Seeded Employees | `Screenshot 2026-12-24 at 5.37.10 PM.png` | [Section 4.4](#44-amazon-rds-mysql-community-8413) |
| 16 | SSM Parameter Store (`/employehub/prod/*`) | `Screenshot 2026-12-25 at 12.30.03 AM.png` | [Section 4.5](#45-aws-systems-manager-parameter-store--session-manager) |
| 17 | Amazon ECR Repositories | `Screenshot 2026-12-25 at 12.31.40 AM.png` | [Section 4.6](#46-amazon-ecr-elastic-container-registry) |
| 18 | Application Load Balancer (`employehub-alb`) | `Screenshot 2026-12-25 at 12.34.01 AM.png` | [Section 4.7](#47-application-load-balancer-employehub-alb) |
| 19 | ECS Task Definitions | `Screenshot 2026-12-25 at 12.35.58 AM.png` | [Section 4.8](#48-amazon-ecs-cluster-task-definitions--services) |
| 20 | ECS Cluster & Services | `Screenshot 2026-12-25 at 12.36.04 AM.png` | [Section 4.8](#48-amazon-ecs-cluster-task-definitions--services) |
| 21 | ECS Deployment Timeline | `Screenshot 2026-12-24 at 11.33.37 PM.png` | [Section 4.8](#48-amazon-ecs-cluster-task-definitions--services) |
| 22 | GitHub Actions Successful Run (`1m 5s`) | `Screenshot 2026-12-24 at 11.03.33 PM.png` | [Section 6](#6-cicd-pipeline-workflow) |
| 23 | Live PeopleHub Dashboard | `Screenshot 2026-12-25 at 12.04.15 AM.png` | [Section 7](#7-how-to-access-the-application) |
| 24 | Live PeopleHub Reports & Analytics | `Screenshot 2026-12-25 at 12.05.41 AM.png` | [Section 7](#7-how-to-access-the-application) |

---

## 6. CI/CD Pipeline Workflow

The pipeline is defined in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) and runs job **`build-test-deploy`** on **`runs-on: self-hosted`**.

### Workflow Diagram

```mermaid
flowchart TD
    A["Developer runs git push origin main"] --> B["GitHub triggers .github/workflows/deploy.yml<br/>(push to main only)"]
    B --> C["Job assigned to EC2 self-hosted runner<br/>(i-07ec17eb3e8de4bd7)"]
    C --> D["actions/checkout@v4"]
    D --> E["Run backend unit tests<br/>(node:20-alpine: npm test)"]
    E --> F["Authenticate to AWS via OIDC<br/>(AWS_DEPLOY_ROLE_ARN)"]
    F --> G["Login Docker to Amazon ECR (ap-south-2)"]
    G --> H["docker build backend & frontend<br/>(:github.sha and :latest)"]
    H --> I["Smoke test frontend container<br/>on port 8080 (/healthz)"]
    I --> J["docker push both images to ECR"]
    J --> K{"ECS service ACTIVE?"}
    K -- "Yes" --> L["aws ecs update-service<br/>--force-new-deployment"]
    K -- "No (first push)" --> M["Skip deploy step cleanly"]
    L --> N["ECS Agent pulls new image from ECR,<br/>reads SSM params & restarts container"]
    N --> O["docker image prune -f (if: always)"]
    M --> O
    O --> P["Report Pass / Fail in GitHub Actions"]
```

### Actual Pipeline Run (Completed in `1m 5s`)

| Step | Action | Runtime |
| --- | --- | --- |
| 1 | Checkout source code (`actions/checkout@v4`) | `1s` |
| 2 | Run backend unit tests in `node:20-alpine` (`backend/tests/utils.test.js`) | `2s` |
| 3 | Debug OIDC claims *(temporary step; safe to remove later)* | `1s` |
| 4 | Authenticate to AWS using OIDC (`aws-actions/configure-aws-credentials@v4`) | `1s` |
| 5 | Login Docker to Amazon ECR (`aws-actions/amazon-ecr-login@v2`) | `0s` |
| 6 | Build backend & frontend Docker images (`VITE_API_URL=/api`) | `24s` |
| 7 | Smoke test new frontend container on port `8080` (`curl -fsS http://localhost:8080/healthz`) | `4s` |
| 8 | Push images (`:<sha>` and `:latest`) to Amazon ECR | `13s` |
| 9 | Deploy updated images to ECS (`aws ecs update-service --force-new-deployment`) | `3s` |
| 10 | Clean up dangling Docker layers (`docker image prune -f`) | `0s` |

![GitHub Actions Successful CI/CD Run](docs/Screenshot%202026-12-24%20at%2011.03.33%E2%80%AFPM.png)

> **Cleanup tip:** Lines 35–38 of [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) contain a temporary `Debug OIDC claims` step used while configuring the IAM OIDC trust policy. It prints only non-secret token metadata and can be removed whenever you are done debugging.

---

## 7. How to Access the Application

1. Open your browser and navigate to the ALB DNS URL:
   ```text
   http://employehub-alb-1581871956.ap-south-2.elb.amazonaws.com
   ```
   *(Replace with your ALB DNS name if you recreate the stack. Note that the listener is currently HTTP port `80` — for HTTPS in production, add an ACM TLS certificate and an HTTP→HTTPS redirect.)*
2. Sign in using one of the demo accounts listed in [Section 1](#demo-login-accounts-seeded-via-npm-run-dbinit) (for example, Admin: `admin@peoplehub.io`).

### Live Dashboard (`/dashboard`)
Displays today's attendance shift status, total employees (`14`: 13 active, 1 on leave), present today (`11`), pending leaves (`4`), departments (`6`), 7-day attendance trend, and headcount by department:

![Live PeopleHub Dashboard](docs/Screenshot%202026-12-25%20at%2012.04.15%E2%80%AFAM.png)

### Live Reports & Analytics (`/reports`)
Displays headcount & payroll breakdown, access role distribution (`1` admin, `2` hr, `4` manager, `7` employee), and formula-safe CSV exports (`Employees CSV`, `Attendance CSV`, `Leaves CSV`):

![Live PeopleHub Reports and Analytics](docs/Screenshot%202026-12-25%20at%2012.05.41%E2%80%AFAM.png)

### Health Check Endpoints

```bash
# Backend + RDS MySQL health check (expects 200 OK & "database":"connected")
curl -i http://employehub-alb-1581871956.ap-south-2.elb.amazonaws.com/api/health

# Frontend Nginx health check (expects 200 OK & "ok")
curl -i http://employehub-alb-1581871956.ap-south-2.elb.amazonaws.com/healthz
```

### Key API Endpoints

`GET /api/health`, `POST /api/auth/login`, `GET /api/auth/me`, `GET /api/dashboard`, `/api/employees`, `/api/departments`, `/api/attendance`, `/api/leaves`, `/api/reports/{headcount,attendance,leaves,export/:type,audit}`.

---

## 8. Troubleshooting and Common Issues

### Quick Verification Commands (on EC2 via Session Manager)

```bash
# 1. Check Docker engine and running containers
docker --version && docker ps

# 2. Check GitHub Actions self-hosted runner
sudo ~/actions-runner/svc.sh status
sudo journalctl -u "actions.runner.*" -n 30 --no-pager

# 3. Check ECS Agent and cluster binding
cat /etc/ecs/ecs.config
sudo systemctl status ecs --no-pager

# 4. Check memory and swap
free -h

# 5. Verify RDS connectivity (port 3306) and tables
timeout 5 bash -c "</dev/tcp/database-1.cdmaom4ui7s0.ap-south-2.rds.amazonaws.com/3306" && echo "OPEN" || echo "BLOCKED"
MYSQL_PWD="$DB_PASSWORD" mysql -h database-1.cdmaom4ui7s0.ap-south-2.rds.amazonaws.com -P 3306 -u admin -D peoplehub -e "SHOW TABLES; SELECT COUNT(*) FROM employees;"
```

### Common Issues & Fixes (Actual Issues Encountered)

| Symptom / Error | Root Cause | Fix |
| --- | --- | --- |
| Local login returns `Request failed (403)` | macOS AirPlay uses port `5000` while Express defaults to `5001` | Pointed `frontend/vite.config.js` proxy to `http://localhost:5001` and improved error parsing in `frontend/src/api/client.js`. |
| Nginx fails in AWS: `host not found in upstream "backend"` | `location /api/` used Docker Compose DNS (`backend:5000`) | Commented out `location /api/` in [`frontend/nginx.conf`](frontend/nginx.conf); ALB routes `/api/*` directly to `employehub-be-tg`. |
| `tee: /etc/ecs/ecs.config: No such file or directory` | Standard AL2023 AMI doesn't include `ecs-init` | Installed `ecs-init` (`sudo dnf install -y ecs-init`), created `/etc/ecs`, wrote `ECS_CLUSTER=employehub-cluster`, enabled `ecs`. |
| `ecsTaskExecutionRole` missing in ECS dropdown | Trust policy used `ecs.amazonaws.com` instead of `ecs-tasks.amazonaws.com` | Updated trust relationship principal to `ecs-tasks.amazonaws.com`. |
| `Not authorized to perform sts:AssumeRoleWithWebIdentity` | GitHub emitted an immutable-ID `sub` claim | Updated `github-actions-employehub-role` trust policy `StringEquals` condition to match the exact `sub` claim. |
| `Request ARN is invalid` | Whitespace or typo in `AWS_DEPLOY_ROLE_ARN` secret | Re-copied the exact IAM Role ARN with no extra spaces or newlines. |
| `CannotPullECRContainerError ... ecr:GetAuthorizationToken` | Missing `AmazonECSTaskExecutionRolePolicy` on `ecsTaskExecutionRole` | Attached `AmazonECSTaskExecutionRolePolicy` and forced a new deployment. |
| `getaddrinfo ENOTFOUND arn:aws:ssm:...` | SSM ARNs configured as plain `Value` instead of `ValueFrom` | Switched the 4 keys to `ValueFrom` (`"secrets"`) in a new task definition revision. |
| Backend exits with code `1` after fixing SSM | `DB_PORT` set to `peoplehub` and `DB_NAME` missing | Created revision `:3` with `DB_PORT=3306` and `DB_NAME=peoplehub`. |
| `ssm:GetParameters ... no permissions boundary allows...` | Permissions boundary capped `ecsTaskExecutionRole` | Removed the permissions boundary and retained inline policy `EmployeHubReadSSMParams`. |
| `insufficient memory available` during deploy | Old container still held memory/port while launching replacement | Set ECS service deployment options to **Min healthy `0%` / Max `100%`**. |
| `503 Service Temporarily Unavailable` (`awselb/2.0`) | No healthy task registered in Target Group | Check ECS cluster registered instance count, service task status, target group health, and `/ecs/employehub-backend` logs in CloudWatch. |

---

## 9. Security Notes & Best Practices

- **No permanent AWS keys in GitHub:** GitHub Actions uses OIDC temporary credentials locked to `muskuVenkatesh/EmployeHub` branch `main`.
- **Self-hosted runner safety on a public repo:** Workflow triggers only on `push` to `main` (never `pull_request`). Keep fork PR workflow approval enabled in GitHub settings.
- **Network isolation & closed SSH:** Only `employehub-alb-sg` accepts internet traffic (`:80`). RDS has Internet access gateway `Disabled` and accepts port `3306` only from `employehub-ecs-ec2-sg`. Port `22` is closed everywhere; EC2 access uses **SSM Session Manager** with **IMDSv2 Required**.
- **Application-level security:** `bcryptjs` password hashing, `helmet` security headers, rate-limited `/api/auth` (50 requests / 15 min), parameterized `mysql2/promise` queries, non-root `USER node` backend container, TLS database connections (`DB_SSL=true`), and formula-injection-safe CSV exports.
- **Recommended hardening for production:**
  - Change `/employehub/prod/DB_PASSWORD` and `/employehub/prod/JWT_SECRET` in SSM Parameter Store from `String` to **`SecureString`** (and `DB_PASSWORD` data type from `integer` to `text`).
  - Add an ACM certificate and HTTPS listener (`:443`) on `employehub-alb`.
  - Remove the temporary `Debug OIDC claims` step from [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).
  - Avoid committing screenshots that display sensitive values, passwords, or registration tokens in public repositories.
  - Note: [`infra/aws/`](infra/aws/) contains earlier starter **Fargate** reference templates (`peoplehub-*`); the live deployment documented here uses **ECS on EC2** (`employehub-*`) in `ap-south-2`.

---

## 10. Local Development & AWS Cleanup

### Run Locally with Docker Compose

```bash
cp .env.example .env
docker compose up --build
```
- Frontend: `http://localhost`
- Backend health check: `http://localhost:5000/api/health`

### Run Locally without Docker

```bash
# 1. Load database schema
mysql -u root -p < database/schema.sql

# 2. Backend (macOS uses PORT=5001 to avoid AirPlay on 5000)
cd backend && npm install && npm run db:init && npm run dev

# 3. Run unit tests
cd backend && npm test

# 4. Frontend (Vite proxies /api -> http://localhost:5001)
cd frontend && npm install && npm run dev
```

### AWS Cleanup Order (to Avoid Ongoing Charges)

> **Cost reminder:** `db.m6gd.large` and `t3.medium` incur hourly AWS charges when left running. Delete resources in this order when finished:

1. **ECS:** Scale `employehub-backend-svc` and `employehub-frontend-svc` to `0` → delete both services → delete `employehub-cluster`.
2. **ALB:** Delete `employehub-alb` → delete target groups `employehub-fe-tg` and `employehub-be-tg`.
3. **EC2 & Runner:** Deregister the runner in GitHub **Settings → Actions → Runners** → terminate `i-07ec17eb3e8de4bd7`.
4. **RDS:** Delete `database-1` → delete `employehub-rds-subnet-group`.
5. **ECR:** Delete `employehub-backend` and `employehub-frontend`.
6. **SSM & Logs:** Delete `/employehub/prod/*` parameters and `/ecs/employehub-*` log groups.
7. **VPC & IAM:** Delete `employehub-vpc` → remove `github-actions-employehub-role` and the OIDC provider if unused.
