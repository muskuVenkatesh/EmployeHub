#!/usr/bin/env bash
# Build and push PeopleHub backend & frontend Docker images to Amazon ECR.
set -euo pipefail

AWS_REGION="${AWS_REGION:-us-east-1}"
AWS_ACCOUNT_ID="${AWS_ACCOUNT_ID:-$(aws sts get-caller-identity --query Account --output text)}"
IMAGE_TAG="${IMAGE_TAG:-$(git rev-parse --short HEAD 2>/dev/null || echo 'latest')}"
ECR_REGISTRY="${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
BACKEND_REPO="${ECR_BACKEND_REPO:-peoplehub-backend}"
FRONTEND_REPO="${ECR_FRONTEND_REPO:-peoplehub-frontend}"
API_URL="${VITE_API_URL:-/api}"

echo ">> Ensuring ECR repositories exist in ${AWS_REGION}..."
aws ecr describe-repositories --repository-names "${BACKEND_REPO}" --region "${AWS_REGION}" >/dev/null 2>&1 \
  || aws ecr create-repository --repository-name "${BACKEND_REPO}" --region "${AWS_REGION}" \
       --image-scanning-configuration scanOnPush=true

aws ecr describe-repositories --repository-names "${FRONTEND_REPO}" --region "${AWS_REGION}" >/dev/null 2>&1 \
  || aws ecr create-repository --repository-name "${FRONTEND_REPO}" --region "${AWS_REGION}" \
       --image-scanning-configuration scanOnPush=true

echo ">> Authenticating Docker with ECR..."
aws ecr get-login-password --region "${AWS_REGION}" \
  | docker login --username AWS --password-stdin "${ECR_REGISTRY}"

echo ">> Building & pushing backend image (${IMAGE_TAG})..."
docker build --platform linux/amd64 -t "${BACKEND_REPO}:${IMAGE_TAG}" ./backend
docker tag "${BACKEND_REPO}:${IMAGE_TAG}" "${ECR_REGISTRY}/${BACKEND_REPO}:${IMAGE_TAG}"
docker tag "${BACKEND_REPO}:${IMAGE_TAG}" "${ECR_REGISTRY}/${BACKEND_REPO}:latest"
docker push "${ECR_REGISTRY}/${BACKEND_REPO}:${IMAGE_TAG}"
docker push "${ECR_REGISTRY}/${BACKEND_REPO}:latest"

echo ">> Building & pushing frontend image (${IMAGE_TAG})..."
docker build --platform linux/amd64 --build-arg VITE_API_URL="${API_URL}" -t "${FRONTEND_REPO}:${IMAGE_TAG}" ./frontend
docker tag "${FRONTEND_REPO}:${IMAGE_TAG}" "${ECR_REGISTRY}/${FRONTEND_REPO}:${IMAGE_TAG}"
docker tag "${FRONTEND_REPO}:${IMAGE_TAG}" "${ECR_REGISTRY}/${FRONTEND_REPO}:latest"
docker push "${ECR_REGISTRY}/${FRONTEND_REPO}:${IMAGE_TAG}"
docker push "${ECR_REGISTRY}/${FRONTEND_REPO}:latest"

echo ">> Done! Images pushed to:"
echo "   ${ECR_REGISTRY}/${BACKEND_REPO}:${IMAGE_TAG}"
echo "   ${ECR_REGISTRY}/${FRONTEND_REPO}:${IMAGE_TAG}"
