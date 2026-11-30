#!/usr/bin/env bash
# Deploys HeritageVerse (backend + website) to the AWS account you are signed in to.
# Made for AWS CloudShell (already has the AWS CLI, Node.js and npm). Also works on Linux/macOS.
#
#   unzip heritageverse-deploy.zip && cd aws-iitb && bash scripts/deploy.sh
#
# Options (environment variables): REGION, STACK_NAME, MODEL_ID, ENABLE_AMAZON_MAPS
set -uo pipefail

# In CloudShell, AWS_REGION is the region selected in the console.
REGION="${REGION:-${AWS_REGION:-us-east-1}}"
STACK_NAME="${STACK_NAME:-heritageverse}"
case "$REGION" in
  us-*) DEFAULT_MODEL="us.amazon.nova-lite-v1:0" ;;
  *)    DEFAULT_MODEL="amazon.nova-lite-v1:0" ;;  # the Lambda also tries the apac./eu. profile at runtime
esac
MODEL_ID="${MODEL_ID:-$DEFAULT_MODEL}"
ENABLE_AMAZON_MAPS="${ENABLE_AMAZON_MAPS:-true}"

cd "$(dirname "$0")/.."
step() { printf '\n\033[36m==> %s\033[0m\n' "$1"; }
fail() { printf '\033[31mERROR: %s\033[0m\n' "$1"; exit 1; }
warn() { printf '\033[33m%s\033[0m\n' "$1"; }

command -v aws >/dev/null || fail "AWS CLI not found"
command -v npm >/dev/null || fail "Node.js / npm not found"

step "Checking AWS login"
ACCOUNT=$(aws sts get-caller-identity --query Account --output text) || fail "Not signed in to AWS"
echo "Account $ACCOUNT, region $REGION"

step "Checking Bedrock model access ($MODEL_ID)"
if ! aws bedrock-runtime converse --region "$REGION" --model-id "$MODEL_ID" \
     --messages '[{"role":"user","content":[{"text":"Reply with OK"}]}]' \
     --query "output.message.content[0].text" --output text; then
  warn "WARNING: Bedrock call failed. Deploying anyway; AI listing/planning will use fallbacks until the model is reachable."
fi

BUCKET="heritageverse-artifacts-$ACCOUNT-$REGION"
step "Preparing artifact bucket $BUCKET"
if ! aws s3api head-bucket --bucket "$BUCKET" 2>/dev/null; then
  if [ "$REGION" = "us-east-1" ]; then
    aws s3api create-bucket --bucket "$BUCKET" --region "$REGION" >/dev/null || fail "Could not create artifact bucket"
  else
    aws s3api create-bucket --bucket "$BUCKET" --region "$REGION" \
      --create-bucket-configuration LocationConstraint="$REGION" >/dev/null || fail "Could not create artifact bucket"
  fi
fi

step "Packaging backend"
aws cloudformation package --region "$REGION" --template-file backend/template.yaml \
  --s3-bucket "$BUCKET" --output-template-file backend/packaged.yaml >/dev/null || fail "Packaging failed"

stack_status() { aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK_NAME" \
                   --query "Stacks[0].StackStatus" --output text 2>/dev/null || echo "NONE"; }
clear_failed_stack() {
  # A stack whose first create failed cannot be updated; delete it so we can create it again.
  if [ "$(stack_status)" = "ROLLBACK_COMPLETE" ]; then
    warn "Removing the failed stack from a previous attempt..."
    aws cloudformation delete-stack --region "$REGION" --stack-name "$STACK_NAME"
    aws cloudformation wait stack-delete-complete --region "$REGION" --stack-name "$STACK_NAME"
  fi
}
deploy_stack() {
  aws cloudformation deploy --region "$REGION" --template-file backend/packaged.yaml --stack-name "$STACK_NAME" \
    --capabilities CAPABILITY_IAM CAPABILITY_AUTO_EXPAND --no-fail-on-empty-changeset \
    --parameter-overrides "ModelId=$MODEL_ID" "EnableAmazonMaps=$1"
}
show_failures() {
  warn "Failure reason:"
  aws cloudformation describe-stack-events --stack-name "$STACK_NAME" --region "$REGION" --max-items 40 \
    --query "StackEvents[?contains(ResourceStatus,'FAILED')].[LogicalResourceId,ResourceStatusReason]" --output text
}

step "Deploying CloudFormation stack '$STACK_NAME' in $REGION (first run takes ~5-10 minutes for CloudFront)"
clear_failed_stack
if ! deploy_stack "$ENABLE_AMAZON_MAPS"; then
  show_failures
  if [ "$ENABLE_AMAZON_MAPS" = "true" ]; then
    warn "Retrying once without the Amazon Maps API key (the site will use OpenStreetMap tiles)..."
    clear_failed_stack
    deploy_stack false || { show_failures; fail "Stack deploy failed"; }
  else
    fail "Stack deploy failed"
  fi
fi

step "Reading stack outputs"
out() { aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK_NAME" \
          --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
API_URL=$(out ApiUrl); SITE_URL=$(out SiteUrl); SITE_BUCKET=$(out SiteBucketName)
DIST_ID=$(out DistributionId); MAP_KEY_NAME=$(out MapKeyName)
echo "API:  $API_URL"
echo "Site: $SITE_URL"

MAP_KEY=""
if [ -n "$MAP_KEY_NAME" ] && [ "$MAP_KEY_NAME" != "None" ]; then
  MAP_KEY=$(aws location describe-key --region "$REGION" --key-name "$MAP_KEY_NAME" --query Key --output text 2>/dev/null) \
    || { MAP_KEY=""; warn "Could not read map key, using OpenStreetMap tiles instead."; }
fi

step "Building website"
( cd frontend && { [ -d node_modules ] || npm install --no-audit --no-fund; } && npm run build ) || fail "Website build failed"
printf '{"apiUrl":"%s","mapKey":"%s","region":"%s"}\n' "$API_URL" "$MAP_KEY" "$REGION" > frontend/dist/config.json

step "Uploading website to S3"
aws s3 sync frontend/dist "s3://$SITE_BUCKET" --delete --region "$REGION" --exclude config.json \
  --cache-control "public,max-age=300" || fail "Upload failed"
aws s3 cp frontend/dist/config.json "s3://$SITE_BUCKET/config.json" --region "$REGION" \
  --cache-control "no-cache" --content-type "application/json" || fail "Upload failed"

step "Refreshing CloudFront cache"
aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/*" >/dev/null

step "Warming up the API (seeds the Jaipur catalog)"
curl -sf --max-time 30 "$API_URL/catalog?city=all" >/dev/null && echo "Catalog ready." || warn "Warm-up call failed (try opening the site anyway)."
step "Pre-translating the catalogue to Hindi with Amazon Translate (cached for all visitors)"
for i in 1 2 3 4 5 6; do curl -s --max-time 30 "$API_URL/catalog?city=all&lang=hi" >/dev/null; echo -n "."; done; echo
echo "Hindi catalogue ready."
echo "Impact dashboard: $(out DashboardUrl)"

printf '\n\033[32mDone! Your live prototype: %s\033[0m\n' "$SITE_URL"
echo "(If the page is blank for a minute, CloudFront is still finishing. Refresh shortly.)"
