# KambalConnect — Guided One-Command AWS Deployment (Windows PowerShell)
param(
    [string]$StackName = "kambalconnect-winter-hacks",
    [string]$Region = "ap-south-1",
    [string]$BedrockModelId = "apac.amazon.nova-lite-v1:0",
    [string]$BedrockRegion = "ap-south-1",
    [string]$EnableCloudFront = "false",
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

# Ensure AWS CLI, SAM CLI, and Python 3.12 are reachable in PATH for this session
$AwsBin = Join-Path $env:LOCALAPPDATA "Programs\Amazon\AWSCLIV2"
$SamBin = "C:\Program Files\Amazon\AWSSAMCLI\bin"
$PyBin = Join-Path $env:LOCALAPPDATA "Programs\Python\Python312"
foreach ($dir in @($AwsBin, $SamBin, $PyBin, (Join-Path $PyBin "Scripts"))) {
    if ((Test-Path $dir) -and ($env:PATH -notlike "*$dir*")) {
        $env:PATH = "$dir;$env:PATH"
    }
}

Write-Host "=== KambalConnect AWS Deployment ===" -ForegroundColor Cyan

# 1. Verify AWS credentials
Write-Host "[1/4] Checking AWS login..." -ForegroundColor Yellow
$identity = $null
try {
    $identity = aws sts get-caller-identity --output json 2>$null | ConvertFrom-Json
} catch {}

if (-not $identity) {
    Write-Host "Not signed into AWS yet. Running 'aws configure'..." -ForegroundColor Magenta
    Write-Host "Tip: Use region '$Region' and output 'json'." -ForegroundColor DarkGray
    aws configure
    if ($LASTEXITCODE -ne 0) { throw "aws configure failed." }
    $identity = aws sts get-caller-identity --output json | ConvertFrom-Json
}
Write-Host "Authenticated as Account $($identity.Account) ($($identity.Arn))" -ForegroundColor Green

# Clean up a stuck ROLLBACK_COMPLETE stack from an earlier attempt if present
$stackStatus = ""
try {
    $stackStatus = aws cloudformation describe-stacks --stack-name $StackName --region $Region --query "Stacks[0].StackStatus" --output text 2>$null
} catch {
    $stackStatus = ""
}
if ($stackStatus -eq "ROLLBACK_COMPLETE") {
    Write-Host "Found previous ROLLBACK_COMPLETE stack '$StackName'. Deleting it before fresh deploy..." -ForegroundColor Yellow
    aws cloudformation delete-stack --stack-name $StackName --region $Region
    aws cloudformation wait stack-delete-complete --stack-name $StackName --region $Region
    Write-Host "Old failed stack removed." -ForegroundColor DarkGray
}

# 2. Build Lambda package (Linux x86_64 wheels + bundled static frontend for instant HTTPS)
Set-Location $Root
Write-Host "[2/4] Building Lambda package..." -ForegroundColor Yellow
$BuildRoot = Join-Path $Root ".aws-sam\build"
$FnBuild = Join-Path $BuildRoot "ApiFunction"
if (Test-Path $BuildRoot) { Remove-Item -Recurse -Force $BuildRoot }
New-Item -ItemType Directory -Force -Path $FnBuild | Out-Null

# Copy backend app code + frontend static assets
Copy-Item -Recurse -Path (Join-Path $Root "backend\app") -Destination (Join-Path $FnBuild "app")
Copy-Item -Recurse -Path (Join-Path $Root "frontend") -Destination (Join-Path $FnBuild "frontend")

# Install Linux x86_64 wheels compatible with AWS Lambda python3.12
$PyExe = Join-Path $PyBin "python.exe"
if (-not (Test-Path $PyExe)) { $PyExe = "python" }
& $PyExe -m pip install --quiet `
    --target $FnBuild `
    --platform manylinux2014_x86_64 `
    --python-version 3.12 `
    --implementation cp `
    --only-binary=:all: `
    --upgrade `
    -r (Join-Path $Root "backend\requirements.txt")
if ($LASTEXITCODE -ne 0) { throw "pip install for Lambda wheels failed." }

# Rewrite template.yaml inside build folder pointing CodeUri to ApiFunction/
$Tpl = Get-Content (Join-Path $Root "template.yaml") -Raw
$Tpl = $Tpl -replace "CodeUri:\s*backend/", "CodeUri: ApiFunction/"
Set-Content -Path (Join-Path $BuildRoot "template.yaml") -Value $Tpl -Encoding UTF8

# 3. Deploy CloudFormation stack via AWS SAM
Write-Host "[3/4] Deploying stack '$StackName' to $Region (EnableCloudFront=$EnableCloudFront)..." -ForegroundColor Yellow
sam deploy `
    --template-file (Join-Path $Root ".aws-sam\build\template.yaml") `
    --stack-name $StackName `
    --region $Region `
    --capabilities CAPABILITY_IAM `
    --resolve-s3 `
    --no-confirm-changeset `
    --no-fail-on-empty-changeset `
    --parameter-overrides "StageName=prod BedrockRegion=$BedrockRegion BedrockModelId=$BedrockModelId AllowedCorsOrigins=* EnableCloudFront=$EnableCloudFront"

if ($LASTEXITCODE -ne 0) {
    throw "SAM deployment failed with exit code $LASTEXITCODE. Check CloudFormation events above."
}

# 4. Read outputs & sync frontend assets to S3 bucket (plus invalidate CloudFront if enabled)
Write-Host "[4/4] Syncing frontend assets to S3..." -ForegroundColor Yellow
$OutputsRaw = aws cloudformation describe-stacks `
    --stack-name $StackName `
    --region $Region `
    --query "Stacks[0].Outputs" `
    --output json | ConvertFrom-Json

$OutMap = @{}
foreach ($o in $OutputsRaw) { $OutMap[$o.OutputKey] = $o.OutputValue }

if (-not $OutMap["ApiUrl"]) {
    throw "ApiUrl output missing from CloudFormation stack."
}

& (Join-Path $PSScriptRoot "deploy_frontend.ps1") `
    -ApiUrl $OutMap["ApiUrl"] `
    -BucketName $OutMap["FrontendBucketName"] `
    -DistributionId ($OutMap["CloudFrontDistributionId"] | ForEach-Object { $_ })

Write-Host ""
Write-Host "=== DEPLOYMENT COMPLETE! ===" -ForegroundColor Green
Write-Host "Live Website URL : $($OutMap['WebsiteUrl'])" -ForegroundColor Cyan
Write-Host "Live API URL     : $($OutMap['ApiUrl'])" -ForegroundColor Cyan
Write-Host "Health Check     : $($OutMap['ApiUrl'])/api/health" -ForegroundColor DarkGray
Write-Host "S3 Bucket        : $($OutMap['FrontendBucketName'])" -ForegroundColor DarkGray
Write-Host ""

if (-not $NoBrowser) {
    Start-Process $OutMap["WebsiteUrl"]
}
