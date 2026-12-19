# KambalConnect — AWS Architecture & System Design

## High-Level Architecture

```mermaid
flowchart LR
    U["Volunteers, Donors & Shelter Coordinators\n(Web / Mobile Browser)"]
    CF["Amazon CloudFront\n(HTTPS CDN + OAC)"]
    S3["Amazon S3\n(Static Frontend Hosting\nor AWS Amplify)"]
    APIGW["Amazon API Gateway\n(HTTP API v2 + CORS)"]
    LAMBDA["AWS Lambda (Python 3.12)\nFastAPI + Mangum"]
    BEDROCK["Amazon Bedrock\n(Amazon Nova Lite / Claude Haiku)\nConverse API"]
    DDB_N[("Amazon DynamoDB\nkambalconnect-needs")]
    DDB_S[("Amazon DynamoDB\nkambalconnect-shelters")]
    DDB_P[("Amazon DynamoDB\nkambalconnect-pledges")]

    U -->|HTTPS| CF
    CF -->|SigV4 OAC| S3
    U -->|REST JSON| APIGW
    APIGW --> LAMBDA
    LAMBDA -->|Multilingual Triage & Briefing| BEDROCK
    LAMBDA -->|CRUD + Status| DDB_N
    LAMBDA -->|Beds & Stock| DDB_S
    LAMBDA -->|Pledge & Verify| DDB_P
```

## AI Multilingual Triage Flow (`POST /api/ai/triage`)

```mermaid
sequenceDiagram
    participant V as Volunteer Browser
    participant L as Lambda (FastAPI)
    participant B as Amazon Bedrock
    participant G as Landmark Grounding
    participant D as DynamoDB

    V->>L: Paste Hinglish / Hindi / English message
    L->>B: Converse API (strict JSON schema prompt)
    B-->>L: city, landmark, people_count, urgency, items, suggested_action
    L->>G: Match landmark to verified India lat/lng coordinates
    G-->>L: Grounded GPS coordinates
    L-->>V: Structured preview card (editable)
    V->>L: Confirm & Post Alert (POST /api/needs)
    L->>D: PutItem (status = open)
    D-->>L: Stored
    L-->>V: Live pin appears on Leaflet map
```

## Data Model (Amazon DynamoDB — On-Demand)

| Table | Partition Key | GSI | Purpose |
| :--- | :--- | :--- | :--- |
| `kambalconnect-needs-prod` | `id` (`S`) | `city-index` (`city`) | Urgent relief alerts with GPS coords, urgency, item counts, pledged totals, and workflow status (`open` → `partial` → `claimed` → `fulfilled`). |
| `kambalconnect-shelters-prod` | `id` (`S`) | — | Municipal & NGO *Rain Basera* night shelters with capacity, live occupancy, blanket stock, meals ready, and tags. |
| `kambalconnect-pledges-prod` | `id` (`S`) | `need-id-index` (`need_id`) | Donor commitments linked to a need pin, supporting partial pledges and delivery verification timestamps. |

## Dual-Mode Design (Zero-Cost Demo + True AWS)

| Capability | Local Demo Mode (`USE_MOCK_AWS=true`) | AWS Production (`USE_MOCK_AWS=false`) |
| :--- | :--- | :--- |
| Storage | Thread-safe local JSON (`backend/data/local_store.json`) | **Amazon DynamoDB** (3 On-Demand tables) |
| AI Triage | Deterministic Hindi/Hinglish/English parser + landmark index | **Amazon Bedrock** Converse API (`apac.amazon.nova-lite-v1:0`) with graceful fallback |
| Drive Planner | Urgency-weighted nearest-neighbor route optimizer | Route optimizer + **Amazon Bedrock** briefing summary |
| Runtime | Local `uvicorn` serving API + static frontend | **AWS Lambda** (Python 3.12 via Mangum) + **HTTP API Gateway** |

## Security & Reliability Highlights
- **Private S3 bucket** accessed strictly via **CloudFront Origin Access Control (OAC)** with SigV4.
- **Least-privilege IAM** on Lambda: scoped `DynamoDBCrudPolicy` only to the 3 app tables + `bedrock:InvokeModel`.
- **Safe HTML escaping** across all dynamic DOM rendering in the frontend (`escapeHtml()`).
- **Resilient AI fallback**: if Bedrock throttling or model-access delay occurs, the API still parses messages smoothly and discloses the active engine honestly in `/api/health` and the UI badge.

## Estimated AWS Cost (Hackathon / Community Pilot)
- **Lambda + HTTP API Gateway:** ₹0 / free tier for the first 1M requests/month.
- **DynamoDB (PAY_PER_REQUEST):** ₹0 / free tier (25 GB storage + generous read/write capacity).
- **S3 + CloudFront:** Pennies/month (free tier covers pilot traffic).
- **Amazon Bedrock (Nova Lite):** ~₹0.005–₹0.02 per triage request.
