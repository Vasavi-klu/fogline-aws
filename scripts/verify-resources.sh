#!/usr/bin/env bash
# Read-only checks that the FogLine stack is healthy. Creates nothing.
set -euo pipefail
REGION="${AWS_REGION:-ap-south-1}"
STAGE="${STAGE:-prod}"
STACK="${STACK_NAME:-fogline-${STAGE}}"

echo "== Stack status"
aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" --query 'Stacks[0].StackStatus' --output text
echo "== Resources"
aws cloudformation list-stack-resources --stack-name "$STACK" --region "$REGION" \
  --query 'StackResourceSummaries[].[LogicalResourceId,ResourceType,ResourceStatus]' --output table
API="$(aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" --query "Stacks[0].Outputs[?OutputKey=='ApiBaseUrl'].OutputValue" --output text)"
echo "== GET $API/health"
curl -sS "$API/health"; echo
echo "== EventBridge rule (dead-man's switch)"
aws events list-rules --name-prefix "$STACK" --region "$REGION" --query 'Rules[].[Name,ScheduleExpression,State]' --output table
echo "== DynamoDB TTL"
for T in FogReports ActiveTrips TripAlerts; do
  aws dynamodb describe-time-to-live --table-name "FogLine-${T}-${STAGE}" --region "$REGION" --query 'TimeToLiveDescription.[TimeToLiveStatus,AttributeName]' --output text
done
echo "== SNS subscriptions"
TOPIC="$(aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" --query "Stacks[0].Outputs[?OutputKey=='AlertTopicArn'].OutputValue" --output text)"
aws sns list-subscriptions-by-topic --topic-arn "$TOPIC" --region "$REGION" --query 'Subscriptions[].[Protocol,SubscriptionArn]' --output table
echo "== Bedrock model access (list models available to this account in the region)"
aws bedrock list-foundation-models --region "$REGION" --query 'modelSummaries[?contains(modelId, `nova`)].modelId' --output text | head -c 600; echo
echo "== Recent dead-man checker log lines"
aws logs tail "/aws/lambda/FogLine-DeadmanChecker-${STAGE}" --since 10m --region "$REGION" 2>/dev/null | tail -n 10 || true
