# Step-by-Step AWS Deployment Guide

Deploy **KambalConnect** to your AWS account in ~10 minutes using **AWS SAM** (`template.yaml`).

---

## Prerequisites
1. **AWS Account** (Free Tier works cleanly).
2. **AWS CLI v2** installed & configured:
   ```powershell
   aws --version
   aws configure
   # Region: ap-south-1 (Mumbai) — recommended for India
   ```
3. **AWS SAM CLI** installed:
   ```powershell
   sam --version
   ```
   *(On Windows: `winget install Amazon.SAM-CLI`)*

---

## Step 1 — Enable Amazon Bedrock Model Access
1. Open the **AWS Console** → search **Amazon Bedrock** → switch region to **`ap-south-1` (Mumbai)** (or `us-east-1` if you prefer).
2. In the left sidebar, click **Model access** (or **Foundation models**).
3. Request / confirm access for **Amazon Nova Lite** (`apac.amazon.nova-lite-v1:0`) — fast, low-cost, great Hindi/Hinglish/English support.
   - *Alternative:* You can pass any enabled model ID (e.g., `amazon.nova-micro-v1:0` or `anthropic.claude-3-5-haiku-20241022-v1:0`) using `--parameter-overrides`.

---

## Step 2 — Build & Deploy the Backend + Infrastructure (SAM)
From the project root (`winter-hacks-aws/`):

```powershell
# Optional: copy sample config
Copy-Item samconfig.toml.example samconfig.toml

# Build Lambda package (FastAPI + Mangum + Pydantic)
sam build --use-container   # or simply `sam build` if Python 3.12 is active locally

# Deploy stack to AWS
sam deploy --guided
```

Recommended answers for `--guided`:
- **Stack Name:** `kambalconnect-winter-hacks`
- **AWS Region:** `ap-south-1`
- **StageName:** `prod`
- **BedrockModelId:** `apac.amazon.nova-lite-v1:0`
- **BedrockRegion:** `ap-south-1`
- **Confirm changes before deploy:** `Y`
- **Allow SAM CLI IAM role creation:** `Y`
- **Save arguments to configuration file:** `Y`

When deployment completes, copy the **Outputs**:
- `ApiUrl` (e.g., `https://xyz123.execute-api.ap-south-1.amazonaws.com`)
- `WebsiteUrl` (e.g., `https://d123abc.cloudfront.net`)
- `FrontendBucketName`
- `CloudFrontDistributionId`

> **Note:** On the very first API call, Lambda automatically seeds realistic India cold-wave alerts, *Rain Basera* night shelters, and sample pledges into your 3 DynamoDB tables!

---

## Step 3 — Verify the Live AWS Backend
```powershell
curl https://<YOUR-API-URL>/api/health
```
Confirm it returns:
```json
{
  "status": "ok",
  "mode": "aws-production",
  "storage_backend": "amazon-dynamodb",
  "ai_backend": "amazon-bedrock",
  "aws_region": "ap-south-1",
  "bedrock_model_id": "apac.amazon.nova-lite-v1:0"
}
```

---

## Step 4 — Deploy the Static Frontend

### Option A: S3 + CloudFront (Recommended — already provisioned by `template.yaml`)
Run the included PowerShell script:
```powershell
.\scripts\deploy_frontend.ps1 `
  -ApiUrl "https://<YOUR-API-URL>" `
  -BucketName "<YOUR-FRONTEND-BUCKET-NAME>" `
  -DistributionId "<YOUR-CLOUDFRONT-DISTRIBUTION-ID>"
```
Open **`WebsiteUrl`** in your browser — you should see the green **AWS Live · DynamoDB + Bedrock** badge in the top navbar!

### Option B: AWS Amplify Hosting (Git-Connected CI/CD)
1. Push this repo to **GitHub**.
2. Open **AWS Amplify** → **Create new app** → Connect your GitHub repo.
3. Amplify auto-detects `amplify.yml` (zero build step needed!).
4. Under **Environment variables**, add:
   - `KAMBAL_API_URL` = `https://<YOUR-API-URL>`
5. Click **Save and deploy**!

---

## Step 5 — Cleanup (After Hackathon Judging)
To avoid leaving cloud resources running after judging finishes:
```powershell
# Empty S3 bucket first
aws s3 rm s3://<YOUR-FRONTEND-BUCKET-NAME> --recursive

# Delete the entire SAM/CloudFormation stack
sam delete --stack-name kambalconnect-winter-hacks --region ap-south-1
```
