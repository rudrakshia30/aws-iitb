<#
  Deploys HeritageVerse to your AWS account (backend + website).

  Prerequisites (one time):
    1. AWS CLI v2 installed:  winget install -e --id Amazon.AWSCLI
    2. Logged in:             aws configure   (or: aws configure sso)
    3. Node.js 18+ installed

  Usage (from the repo root, in PowerShell):
    .\scripts\deploy.ps1
    .\scripts\deploy.ps1 -Region ap-south-1 -ModelId apac.amazon.nova-lite-v1:0
#>
param(
  [string]$Region = "us-east-1",
  [string]$StackName = "heritageverse",
  [string]$ModelId = "us.amazon.nova-lite-v1:0",
  [ValidateSet("true", "false")][string]$EnableAmazonMaps = "true",
  [switch]$SkipBackend
)

# "Continue": every aws/npm call is checked via $LASTEXITCODE. "Stop" would make
# Windows PowerShell 5.1 abort on any native stderr output that is redirected.
$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Fail($msg) { Write-Host "ERROR: $msg" -ForegroundColor Red; exit 1 }

if (-not (Get-Command aws -ErrorAction SilentlyContinue)) { Fail "AWS CLI not found. Install it: winget install -e --id Amazon.AWSCLI (then reopen PowerShell)" }
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { Fail "Node.js / npm not found." }

Step "Checking AWS login"
$account = aws sts get-caller-identity --query Account --output text
if ($LASTEXITCODE -ne 0) { Fail "Not logged in to AWS. Run: aws configure" }
Write-Host "Account $account, region $Region"

if (-not $SkipBackend) {
  Step "Checking Bedrock model access ($ModelId)"
  $probe = '[{"role":"user","content":[{"text":"Reply with OK"}]}]'
  $probeFile = Join-Path $env:TEMP "hv-probe.json"
  Set-Content -Path $probeFile -Value $probe -Encoding ascii
  aws bedrock-runtime converse --region $Region --model-id $ModelId --messages "file://$probeFile" --query "output.message.content[0].text" --output text
  if ($LASTEXITCODE -ne 0) {
    # Not fatal: the site, catalog, maps and translation still work. AI features start
    # working as soon as model access is available (e.g. after new-account verification).
    Write-Host "WARNING: Bedrock call failed. Deploying anyway; AI listing/planning will fail until the model is reachable." -ForegroundColor Yellow
    Write-Host "Check: Bedrock console in $Region > Model catalog > Nova Lite > Open in playground." -ForegroundColor Yellow
  }

  $bucket = "heritageverse-artifacts-$account-$Region"
  Step "Preparing artifact bucket $bucket"
  aws s3api head-bucket --bucket $bucket 2>$null
  if ($LASTEXITCODE -ne 0) {
    if ($Region -eq "us-east-1") { aws s3api create-bucket --bucket $bucket --region $Region | Out-Null }
    else { aws s3api create-bucket --bucket $bucket --region $Region --create-bucket-configuration LocationConstraint=$Region | Out-Null }
    if ($LASTEXITCODE -ne 0) { Fail "Could not create artifact bucket" }
  }

  Step "Packaging backend"
  aws cloudformation package --region $Region --template-file backend/template.yaml --s3-bucket $bucket --output-template-file backend/packaged.yaml | Out-Null
  if ($LASTEXITCODE -ne 0) { Fail "Packaging failed" }

  Step "Deploying CloudFormation stack '$StackName' (first run takes ~5-10 minutes for CloudFront)"
  aws cloudformation deploy --region $Region --template-file backend/packaged.yaml --stack-name $StackName `
    --capabilities CAPABILITY_IAM CAPABILITY_AUTO_EXPAND --no-fail-on-empty-changeset `
    --parameter-overrides "ModelId=$ModelId" "EnableAmazonMaps=$EnableAmazonMaps"
  if ($LASTEXITCODE -ne 0) {
    Write-Host "See the failure reason with:  aws cloudformation describe-stack-events --stack-name $StackName --region $Region --max-items 15" -ForegroundColor Yellow
    Fail "Stack deploy failed"
  }
}

Step "Reading stack outputs"
$outputsJson = aws cloudformation describe-stacks --region $Region --stack-name $StackName --query "Stacks[0].Outputs" --output json
$outputs = @{}
($outputsJson | ConvertFrom-Json) | ForEach-Object { $outputs[$_.OutputKey] = $_.OutputValue }
$apiUrl = $outputs["ApiUrl"]; $siteUrl = $outputs["SiteUrl"]; $siteBucket = $outputs["SiteBucketName"]; $distId = $outputs["DistributionId"]
Write-Host "API:  $apiUrl"
Write-Host "Site: $siteUrl"

$mapKey = ""
if ($outputs["MapKeyName"]) {
  $mapKey = aws location describe-key --region $Region --key-name $outputs["MapKeyName"] --query Key --output text 2>$null
  if ($LASTEXITCODE -ne 0) { $mapKey = ""; Write-Host "Could not read map key, using OpenStreetMap tiles instead." -ForegroundColor Yellow }
}

Step "Building website"
Push-Location frontend
if (-not (Test-Path node_modules)) { npm install --no-audit --no-fund; if ($LASTEXITCODE -ne 0) { Pop-Location; Fail "npm install failed" } }
npm run build
if ($LASTEXITCODE -ne 0) { Pop-Location; Fail "Website build failed" }
Pop-Location

$config = @{ apiUrl = $apiUrl; mapKey = $mapKey; region = $Region } | ConvertTo-Json
[System.IO.File]::WriteAllText((Join-Path $root "frontend/dist/config.json"), $config, (New-Object System.Text.UTF8Encoding $false))

Step "Uploading website to S3"
aws s3 sync frontend/dist "s3://$siteBucket" --delete --region $Region --exclude config.json --cache-control "public,max-age=300"
aws s3 cp frontend/dist/config.json "s3://$siteBucket/config.json" --region $Region --cache-control "no-cache" --content-type "application/json"
if ($LASTEXITCODE -ne 0) { Fail "Upload failed" }

Step "Refreshing CloudFront cache"
aws cloudfront create-invalidation --distribution-id $distId --paths "/*" | Out-Null

Step "Warming up the API (seeds the Jaipur catalog)"
try { Invoke-RestMethod -Uri "$apiUrl/catalog?city=jaipur" -TimeoutSec 30 | Out-Null; Write-Host "Catalog ready." } catch { Write-Host "Warm-up call failed: $_" -ForegroundColor Yellow }

Write-Host "`nDone! Your live prototype: $siteUrl" -ForegroundColor Green
Write-Host "(If the page is blank for a minute, CloudFront is still finishing. Refresh shortly.)"
