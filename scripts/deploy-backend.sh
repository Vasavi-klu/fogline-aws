#!/usr/bin/env bash
# Build and deploy the FogLine backend (Lambda, HTTP API, DynamoDB, SNS, EventBridge) with AWS SAM.
# Prereqs: AWS CLI v2 authenticated (aws configure / aws sso login), AWS SAM CLI, Python 3.12.
# This script creates PAID-CAPABLE resources in YOUR account only when you run it.
set -euo pipefail
cd "$(dirname "$0")/.."

REGION="${AWS_REGION:-ap-south-1}"
STAGE="${STAGE:-prod}"
STACK="${STACK_NAME:-fogline-${STAGE}}"

command -v aws >/dev/null || { echo "AWS CLI not found"; exit 1; }
command -v sam >/dev/null || { echo "AWS SAM CLI not found"; exit 1; }

echo "Checking AWS identity (no secrets are printed)..."
aws sts get-caller-identity --query '{Account:Account,Arn:Arn}' --output table --region "$REGION"

if [[ -z "${GOOGLE_PLACES_API_KEY:-}" ]]; then
  read -r -s -p "Google Places API key (leave empty to skip; stops will show 'unavailable'): " GOOGLE_PLACES_API_KEY
  echo
fi

ORIGINS="${ALLOWED_ORIGINS:-http://localhost:5173}"
EMAIL="${ALERT_EMAIL:-}"

echo "Building..."
sam build --template-file infrastructure/template.yaml --region "$REGION" --use-container 2>/dev/null \
  || sam build --template-file infrastructure/template.yaml --region "$REGION"

echo "Deploying stack $STACK to $REGION ..."
sam deploy \
  --template-file .aws-sam/build/template.yaml \
  --stack-name "$STACK" \
  --region "$REGION" \
  --capabilities CAPABILITY_IAM \
  --resolve-s3 \
  --no-confirm-changeset \
  --no-fail-on-empty-changeset \
  --parameter-overrides \
      "Stage=$STAGE" \
      "AllowedOrigins=$ORIGINS" \
      "GooglePlacesApiKey=${GOOGLE_PLACES_API_KEY}" \
      "BedrockModelId=${BEDROCK_MODEL_ID:-global.amazon.nova-2-lite-v1:0}" \
      "AlertEmail=$EMAIL" \
      "EnableDeadmanTest=${ENABLE_DEADMAN_TEST:-true}"

echo
echo "Stack outputs:"
aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" \
  --query 'Stacks[0].Outputs[].[OutputKey,OutputValue]' --output table
echo
echo "Next: put ApiBaseUrl in frontend/.env.local as VITE_API_BASE_URL, then run scripts/deploy-frontend.sh"
echo "If you set ALERT_EMAIL, confirm the subscription email from AWS SNS."
