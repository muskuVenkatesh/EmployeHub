#!/usr/bin/env bash
# Initialize an Amazon RDS MySQL 8 instance with schema and demo seed data.
# Run this from a bastion host, Cloud9, or ECS one-off task inside the VPC.
#
# Usage:
#   DB_HOST=xxx.rds.amazonaws.com DB_USER=admin DB_PASSWORD=xxx ./infra/aws/init-rds.sh
set -euo pipefail

: "${DB_HOST:?Set DB_HOST to your RDS endpoint}"
: "${DB_USER:?Set DB_USER}"
: "${DB_PASSWORD:?Set DB_PASSWORD}"
DB_PORT="${DB_PORT:-3306}"
DB_NAME="${DB_NAME:-peoplehub}"

echo ">> Applying schema.sql to ${DB_HOST}:${DB_PORT}..."
mysql -h "${DB_HOST}" -P "${DB_PORT}" -u "${DB_USER}" -p"${DB_PASSWORD}" < ./database/schema.sql

echo ">> Running Node.js idempotent seed script against ${DB_NAME}..."
(
  cd ./backend
  DB_HOST="${DB_HOST}" \
  DB_PORT="${DB_PORT}" \
  DB_NAME="${DB_NAME}" \
  DB_USER="${DB_USER}" \
  DB_PASSWORD="${DB_PASSWORD}" \
  DB_SSL="true" \
  npm run db:init
)

echo ">> RDS initialization complete."
