#!/usr/bin/env bash
# Build the React app and publish it to AWS Amplify Hosting using a manual (zip) deployment.
# Alternative: connect the GitHub repo in the Amplify console (frontend/amplify.yml is included).
set -euo pipefail
cd "$(dirname "$0")/.."

REGION="${AWS_REGION:-ap-south-1}"
STAGE="${STAGE:-prod}"
STACK="${STACK_NAME:-fogline-${STAGE}}"
APP_NAME="${AMPLIFY_APP_NAME:-fogline-${STAGE}}"
BRANCH="${AMPLIFY_BRANCH:-main}"

API_URL="${VITE_API_BASE_URL:-$(aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" \
  --query "Stacks[0].Outputs[?OutputKey=='ApiBaseUrl'].OutputValue" --output text)}"
[[ -n "$API_URL" && "$API_URL" != "None" ]] || { echo "Could not determine API URL. Deploy the backend first."; exit 1; }

echo "Building frontend against $API_URL"
(cd frontend && npm ci && VITE_API_BASE_URL="$API_URL" npm run build)
(cd frontend/dist && zip -qr ../../fogline-frontend.zip .)

APP_ID="$(aws amplify list-apps --region "$REGION" --query "apps[?name=='$APP_NAME'].appId | [0]" --output text)"
if [[ -z "$APP_ID" || "$APP_ID" == "None" ]]; then
  APP_ID="$(aws amplify create-app --name "$APP_NAME" --region "$REGION" --query app.appId --output text)"
  aws amplify create-branch --app-id "$APP_ID" --branch-name "$BRANCH" --region "$REGION" >/dev/null
  # SPA fallback so deep links work
  aws amplify update-app --app-id "$APP_ID" --region "$REGION" \
    --custom-rules '[{"source":"</^[^.]+$|\\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json)$)([^.]+$)/>","target":"/index.html","status":"200"}]' >/dev/null
fi

read -r JOB_ID UPLOAD_URL < <(aws amplify create-deployment --app-id "$APP_ID" --branch-name "$BRANCH" --region "$REGION" \
  --query '[jobId,zipUploadUrl]' --output text)
curl -sS -T fogline-frontend.zip "$UPLOAD_URL" >/dev/null
aws amplify start-deployment --app-id "$APP_ID" --branch-name "$BRANCH" --job-id "$JOB_ID" --region "$REGION" >/dev/null
rm -f fogline-frontend.zip

DOMAIN="$(aws amplify get-app --app-id "$APP_ID" --region "$REGION" --query app.defaultDomain --output text)"
URL="https://${BRANCH}.${DOMAIN}"
echo
echo "Deployment started. Frontend URL: $URL"
echo "IMPORTANT: allow this origin in the API (CORS), then redeploy the backend:"
echo "  ALLOWED_ORIGINS=\"$URL,http://localhost:5173\" scripts/deploy-backend.sh"
