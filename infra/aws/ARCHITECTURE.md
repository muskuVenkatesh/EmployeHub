# PeopleHub AWS Production Architecture (ECS Fargate + ECR + RDS)

```text
                        Internet / Users
                               │
                               ▼
              ┌─────────────────────────────────┐
              │  Application Load Balancer (ALB) │
              │        HTTPS (ACM 443)           │
              └──┬────────────────────────────┬──┘
                 │ /* (default)               │ /api/* (priority rule)
                 ▼                            ▼
   ┌──────────────────────────┐  ┌──────────────────────────┐
   │  ECS Fargate Service     │  │  ECS Fargate Service     │
   │  peoplehub-frontend      │  │  peoplehub-backend       │
   │  Nginx + React SPA (:80) │  │  Node.js Express (:5000) │
   │  Private Subnets         │  │  Private Subnets         │
   └────────────┬─────────────┘  └───────┬────────────┬─────┘
                │                        │            │
                ▼                        ▼            ▼
      ┌─────────────────┐      ┌───────────────┐  ┌──────────────────┐
      │   Amazon ECR    │      │ Secrets Mgr   │  │ Amazon RDS       │
      │ Backend &       │      │ DB creds &    │  │ MySQL 8.0        │
      │ Frontend Images │      │ JWT_SECRET    │  │ Multi-AZ Private │
      └─────────────────┘      └───────────────┘  └──────────────────┘
```

## Step-by-Step Provisioning Checklist

### 1. Amazon RDS (MySQL 8.0)
- Engine: **MySQL 8.0**, Multi-AZ recommended for production.
- Subnet group: **Private subnets only** (Public access: **No**).
- Database name: `peoplehub`.
- Security group (`sg-peoplehub-rds`): Allow inbound TCP `3306` **only** from `sg-peoplehub-ecs-backend`.
- Enable automated backups (7+ days) and encryption at rest (KMS).

### 2. AWS Secrets Manager
Create a secret named `peoplehub/prod` with JSON keys:
```json
{
  "DB_HOST": "peoplehub-db.xxxxxxxx.us-east-1.rds.amazonaws.com",
  "DB_USER": "peoplehub_user",
  "DB_PASSWORD": "<strong-generated-password>",
  "JWT_SECRET": "<64-char-random-hex-secret>"
}
```
Attach `secretsmanager:GetSecretValue` permission to `ecsTaskExecutionRole`.

### 3. Amazon ECR (Build & Push Images)
```bash
AWS_REGION=us-east-1 ./infra/aws/deploy-ecr.sh
```
This creates both `peoplehub-backend` and `peoplehub-frontend` repositories (with scan-on-push enabled), builds `linux/amd64` Docker images, and pushes `:latest` and `:<git-sha>`.

### 4. Application Load Balancer (ALB)
- Listener: HTTPS `443` (ACM certificate) with HTTP `80` → `443` redirect.
- Target Group 1 (`tg-peoplehub-frontend`): Target type `ip`, port `80`, health check path `/healthz`.
- Target Group 2 (`tg-peoplehub-backend`): Target type `ip`, port `5000`, health check path `/api/health`.
- Listener rule: If path is `/api/*` → forward to `tg-peoplehub-backend`. Default → `tg-peoplehub-frontend`.

> **Note:** Because the ALB routes `/api/*` directly to the backend target group, the React SPA calls `/api/...` on the exact same domain — zero CORS friction!

### 5. Amazon ECS Fargate Cluster & Services
1. Create cluster `peoplehub-cluster` (Fargate).
2. Create `peoplehub-backend-svc` using `ecs-task-backend.json`, desired count `2`, private subnets, security group `sg-peoplehub-ecs-backend` (inbound `5000` only from `sg-peoplehub-alb`), attached to `tg-peoplehub-backend`.
3. Create `peoplehub-frontend-svc` using `ecs-task-frontend.json`, desired count `2`, private subnets, security group `sg-peoplehub-ecs-frontend` (inbound `80` only from `sg-peoplehub-alb`), attached to `tg-peoplehub-frontend`.
4. Deploy updates via:
```bash
AWS_REGION=us-east-1 ECS_CLUSTER=peoplehub-cluster ./infra/aws/deploy-ecs.sh
```

### 6. Initialize Database Schema & Seed Data
Run once from inside the VPC (or via an ECS Exec / bastion host):
```bash
DB_HOST="<rds-endpoint>" DB_USER="peoplehub_user" DB_PASSWORD="<password>" ./infra/aws/init-rds.sh
```
