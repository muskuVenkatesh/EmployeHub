# PeopleHub Screenshots Checklist

Save your captured screenshots in this folder using the exact filenames below so every image link in the root [README.md](../../README.md) renders automatically on GitHub.

> **Security Tip:** Before committing screenshots to a public GitHub repository, blur or crop out any sensitive values (passwords, secret values, private IPs if desired, or registration tokens).

| # | Filename | What to Capture |
| --- | --- | --- |
| 01 | `01-iam-user-mfa.png` | IAM Users list showing your dedicated admin IAM user with MFA enabled |
| 02 | `02-vpc-resource-map.png` | VPC (`employehub-vpc`) resource map showing 2 public + 2 private subnets, route tables, and Internet Gateway |
| 03 | `03-subnets.png` | Subnets list confirming 2 public subnets (auto-assign public IPv4 enabled) and 2 private subnets |
| 04 | `04-route-tables.png` | Route tables showing public route `0.0.0.0/0 -> igw-...` and private route table with local route only |
| 05 | `05-security-groups.png` | Inbound rules for `employehub-alb-sg`, `employehub-ecs-ec2-sg`, and `employehub-rds-sg` |
| 06 | `06-iam-roles.png` | IAM roles `ecsInstanceRole`, `ecsTaskExecutionRole`, and `github-actions-employehub-role` with attached policies |
| 07 | `07-rds-instance.png` | RDS `employehub-db` status `Available`, MySQL 8.0, `Publicly accessible: No`, `employehub-rds-sg` |
| 08 | `08-ssm-parameters.png` | Parameter Store showing all 4 parameters under `/employehub/prod/*` (values hidden) |
| 09 | `09-ecr-repositories.png` | ECR repositories `employehub-backend` and `employehub-frontend` with `:latest` and commit SHA image tags |
| 10 | `10-ec2-instance.png` | EC2 `employehub-ecs-host` running in `employehub-vpc` with `ecsInstanceRole` and `employehub-ecs-ec2-sg` |
| 11 | `11-github-runner-idle.png` | GitHub **Settings -> Actions -> Runners** showing your self-hosted runner status `Idle` (green) |
| 12 | `12-docker-runner-check.png` | EC2 Session Manager terminal showing `docker --version`, `sudo ./svc.sh status`, and `free -h` |
| 13 | `13-rds-init-tables.png` | Terminal output showing `PORT 3306 OPEN!`, `npm run db:init`, `SHOW TABLES;`, and 5 sample employee rows |
| 14 | `14-alb-target-groups.png` | `employehub-alb` listener rules (`/api/*` -> `employehub-be-tg`, default -> `employehub-fe-tg`) and healthy targets |
| 15 | `15-ecs-cluster-services.png` | `employehub-cluster` showing `1` ACTIVE container instance and both services at `1/1 Running` |
| 16 | `16-ecs-task-definition.png` | `employehub-backend` revision `:3` showing `DB_PORT=3306`, `DB_NAME=peoplehub`, and 4 `ValueFrom` secrets |
| 17 | `17-github-actions-success.png` | GitHub Actions workflow run showing all steps passing green |
| 18 | `18-health-check-curl.png` | Terminal showing `200 OK` from both `/api/health` (`"database":"connected"`) and `/healthz` (`ok`) |
| 19 | `19-app-login-dashboard.png` | Live PeopleHub Login page and Dashboard loaded from the ALB DNS URL |
