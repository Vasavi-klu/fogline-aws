#!/usr/bin/env bash
# Delete everything FogLine created. Irreversible: DynamoDB data is lost.
set -euo pipefail
REGION="${AWS_REGION:-ap-south-1}"
STAGE="${STAGE:-prod}"
STACK="${STACK_NAME:-fogline-${STAGE}}"
APP_NAME="${AMPLIFY_APP_NAME:-fogline-${STAGE}}"

read -r -p "Delete stack '$STACK' and Amplify app '$APP_NAME' in $REGION? Type 'delete' to continue: " ans
[[ "$ans" == "delete" ]] || { echo "Aborted."; exit 1; }

APP_ID="$(aws amplify list-apps --region "$REGION" --query "apps[?name=='$APP_NAME'].appId | [0]" --output text || true)"
if [[ -n "$APP_ID" && "$APP_ID" != "None" ]]; then
  aws amplify delete-app --app-id "$APP_ID" --region "$REGION" >/dev/null && echo "Amplify app deleted"
fi
sam delete --stack-name "$STACK" --region "$REGION" --no-prompts
# SAM's artifact bucket (aws-sam-cli-managed-default) is shared across stacks; remove it only if unused:
echo "If you no longer use SAM, empty and delete the S3 bucket from stack 'aws-sam-cli-managed-default'."
echo "Done. Verify nothing remains:"
echo "  aws cloudformation list-stacks --region $REGION --query \"StackSummaries[?contains(StackName,'fogline') && StackStatus!='DELETE_COMPLETE']\""
