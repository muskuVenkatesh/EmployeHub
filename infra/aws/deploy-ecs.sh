#!/usr/bin/env bash
# Register updated ECS task definitions and trigger a rolling Fargate deployment.
set -euo pipefail

AWS_REGION="${AWS_REGION:-us-east-1}"
AWS_ACCOUNT_ID="${AWS_ACCOUNT_ID:-$(aws sts get-caller-identity --query Account --output text)}"
CLUSTER="${ECS_CLUSTER:-peoplehub-cluster}"
BACKEND_SERVICE="${ECS_BACKEND_SERVICE:-peoplehub-backend-svc}"
FRONTEND_SERVICE="${ECS_FRONTEND_SERVICE:-peoplehub-frontend-svc}"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT

sed -e "s/ACCOUNT_ID/${AWS_ACCOUNT_ID}/g" -e "s/AWS_REGION/${AWS_REGION}/g" \
  ./infra/aws/ecs-task-backend.json > "${TMP_DIR}/backend.json"

sed -e "s/ACCOUNT_ID/${AWS_ACCOUNT_ID}/g" -e "s/AWS_REGION/${AWS_REGION}/g" \
  ./infra/aws/ecs-task-frontend.json > "${TMP_DIR}/frontend.json"

echo ">> Registering CloudWatch log groups..."
aws logs create-log-group --log-group-name /ecs/peoplehub-backend --region "${AWS_REGION}" 2>/dev/null || true
aws logs create-log-group --log-group-name /ecs/peoplehub-frontend --region "${AWS_REGION}" 2>/dev/null || true

echo ">> Registering ECS task definitions..."
BACKEND_TD="$(aws ecs register-task-definition --cli-input-json "file://${TMP_DIR}/backend.json" --region "${AWS_REGION}" --query 'taskDefinition.taskDefinitionArn' --output text)"
FRONTEND_TD="$(aws ecs register-task-definition --cli-input-json "file://${TMP_DIR}/frontend.json" --region "${AWS_REGION}" --query 'taskDefinition.taskDefinitionArn' --output text)"

echo ">> Updating ECS services..."
aws ecs update-service --cluster "${CLUSTER}" --service "${BACKEND_SERVICE}" --task-definition "${BACKEND_TD}" --force-new-deployment --region "${AWS_REGION}"
aws ecs update-service --cluster "${CLUSTER}" --service "${FRONTEND_SERVICE}" --task-definition "${FRONTEND_TD}" --force-new-deployment --region "${AWS_REGION}"

echo ">> Rolling deployment triggered successfully."
