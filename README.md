<p align="center">
  <img src="assets/kambalconnect-cover.png" alt="KambalConnect — AWS Winter Hacks 2026" width="100%" />
</p>

# KambalConnect

**Hyperlocal Cold-Wave Relief & Night Shelter (*Rain Basera*) Coordinator for India**  
Built for **WeMakeDevs × AWS Builder Center — Winter Hacks 2026** (*Bharat Builds Tour*).

🌐 **Live AWS Demo (HTTPS):** **[https://sj8em0a9ub.execute-api.ap-south-1.amazonaws.com](https://sj8em0a9ub.execute-api.ap-south-1.amazonaws.com)**  
🎬 **Demo Video (2:06):** **[https://youtu.be/toGsXgc7ark](https://youtu.be/toGsXgc7ark)**  
🩺 **Live Health Check:** [https://sj8em0a9ub.execute-api.ap-south-1.amazonaws.com/api/health](https://sj8em0a9ub.execute-api.ap-south-1.amazonaws.com/api/health) · **Swagger API Docs:** [https://sj8em0a9ub.execute-api.ap-south-1.amazonaws.com/docs](https://sj8em0a9ub.execute-api.ap-south-1.amazonaws.com/docs)

> *Turn messy Hindi, Hinglish, and English WhatsApp help requests into live, actionable relief pins on a map — so blankets, warm meals, and shelter beds reach the right spot fast, without double-delivering.*

---

## ✨ Key Features

- **Live Hyperlocal Relief Map** — Interactive Leaflet map with **Google Hybrid Satellite** default view (plus `Google Map`, `Terrain`, and `Night` layers), **Cold Zones** overlays, GPS **Near Me**, hover tooltips, turn-by-turn **Route ↗** Google Maps links, and pulsing urgency pins across 6 Indian cold-wave hubs (**Delhi NCR, Lucknow, Jaipur, Patna, Kanpur, Amritsar**).
- **AI Smart Report Triage (Amazon Bedrock)** — Paste messy **English, Hinglish, or Hindi (Devanagari)** field messages and watch AI extract the city, landmark, GPS coordinates, people count, needed items, urgency level, and suggested action.
- **Anti-Duplicate Pledge Workflow** — Claim full or **partial** pledges (`Unclaimed` → `Partially Covered` → `Claimed` → `Delivered`) so donors never waste trips covering the same spot twice.
- **Night Shelter (*Rain Basera*) Directory** — Track live bed occupancy, blanket stocks, hot meals ready, and family/women-friendly facilities with one-click coordinator stock updates.
- **AI Volunteer Drive Planner** — Pick a city, vehicle (`Scooter`, `Car`, `Tempo`), and available supplies to generate an urgency-weighted delivery route on a mini-map, packing checklist, winter fog safety tips, and a copyable **WhatsApp volunteer brief**.
- **Live Impact Dashboard & AWS Health Panel** — Real-time city coverage progress bars, delivery verification table, and live runtime view of `/api/health`.
- **Dual-Mode Architecture** — Runs out of the box locally in zero-cost **Demo Mode** (`USE_MOCK_AWS=true`), and flips cleanly to real **Amazon DynamoDB + Amazon Bedrock** on AWS Lambda (`USE_MOCK_AWS=false`).

---

## 🏗️ AWS Architecture

```mermaid
flowchart LR
    U["Web / Mobile Browser"] --> CF["Amazon CloudFront\n(HTTPS CDN + OAC)"]
    CF --> S3["Amazon S3\n(or AWS Amplify)"]
    U --> APIGW["API Gateway\n(HTTP API v2)"]
    APIGW --> L["AWS Lambda (Python 3.12)\nFastAPI + Mangum"]
    L --> BR["Amazon Bedrock\n(Nova Lite / Claude Haiku)"]
    L --> DDB[("Amazon DynamoDB\nNeeds · Shelters · Pledges")]
```

- **Frontend:** Responsive zero-build SPA (HTML5 + Tailwind CSS + Leaflet JS + Lucide Icons) hosted on **Amazon S3 + CloudFront OAC** or **AWS Amplify Hosting** (`amplify.yml`).
- **Backend:** **Python FastAPI** wrapped with **Mangum** running on **AWS Lambda** behind **HTTP API Gateway v2**.
- **Database:** 3 On-Demand (`PAY_PER_REQUEST`) **Amazon DynamoDB** tables (`Needs`, `Shelters`, `Pledges`).
- **AI Engine:** **Amazon Bedrock** Converse API (`apac.amazon.nova-lite-v1:0` by default) with resilient multilingual fallback.
- **Infrastructure as Code:** Full **AWS SAM** template (`template.yaml`) with least-privilege IAM.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for sequence diagrams, table schemas, security notes, and cost estimates.

---

## 🚀 Quick Start (Local Demo Mode — Zero AWS Cost)

### Windows (1 Command)
```powershell
.\scripts\run_local.ps1
```
This creates `.venv`, installs dependencies, starts FastAPI + serves the frontend on **`http://127.0.0.1:8000`**, and opens your browser automatically!

### Manual Start (Windows / macOS / Linux)
```bash
cd backend
python -m pip install -r requirements-dev.txt
USE_MOCK_AWS=true SERVE_FRONTEND=true uvicorn app.main:app --reload --port 8000
```
- App: `http://127.0.0.1:8000`
- Interactive API Docs (Swagger): `http://127.0.0.1:8000/docs`

### Run Automated API Tests
```bash
cd backend
python -m pytest -v
```

---

## ☁️ Deploy to AWS (SAM + S3/CloudFront or Amplify)

1. Enable **Amazon Bedrock** model access (e.g., `apac.amazon.nova-lite-v1:0` in `ap-south-1`).
2. Run:
   ```powershell
   sam build
   sam deploy --guided
   ```
3. Sync the frontend to your deployed S3 + CloudFront distribution:
   ```powershell
   .\scripts\deploy_frontend.ps1 `
     -ApiUrl "https://<YOUR-API-URL>" `
     -BucketName "<YOUR-BUCKET-NAME>" `
     -DistributionId "<YOUR-DISTRIBUTION-ID>"
   ```

Full step-by-step instructions (including **AWS Amplify Hosting** and cleanup): [docs/DEPLOY_AWS.md](docs/DEPLOY_AWS.md).

---

## 🎬 `<3`-Minute Demo Script

Follow the timed pitch & live walkthrough script in [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md).

---

## 📂 Project Structure

```text
winter-hacks-aws/
├── backend/
│   ├── app/
│   │   ├── config.py        # Dual-mode env configuration
│   │   ├── models.py        # Pydantic v2 schemas
│   │   ├── seed_data.py     # India cities, Rain Basera shelters & landmark index
│   │   ├── storage.py       # Amazon DynamoDB + local JSON repository
│   │   ├── ai.py            # Amazon Bedrock Converse API + Hinglish/Hindi fallback
│   │   └── main.py          # FastAPI routes + Mangum Lambda handler
│   ├── tests/test_api.py    # End-to-end lifecycle tests
│   └── requirements.txt
├── frontend/
│   ├── index.html           # Responsive SPA layout
│   ├── app.js               # Map, AI triage, pledges, shelters, planner & stats
│   ├── styles.css           # Custom markers, animations & theme
│   ├── config.js            # Runtime API URL config
│   └── favicon.svg
├── docs/
│   ├── ARCHITECTURE.md      # Mermaid diagrams, schema & security notes
│   ├── DEPLOY_AWS.md        # Step-by-step AWS SAM / Amplify guide
│   └── DEMO_SCRIPT.md       # <3-min hackathon pitch & Q&A cheatsheet
├── scripts/
│   ├── run_local.ps1        # 1-command local runner
│   └── deploy_frontend.ps1  # S3 + CloudFront sync script
├── template.yaml            # Complete AWS SAM template
├── samconfig.toml.example
├── amplify.yml
└── LICENSE                  # MIT
```

---

## 🛣️ What's Next
- Direct **WhatsApp Business / Telegram webhook** ingestion via **Amazon SQS** + Lambda.
- **Amazon Cognito** sign-in for verified NGOs and shelter coordinators.
- **Amazon SNS** cold-wave SMS/push alerts triggered by IMD minimum temperature drops.
- **Amazon Polly** voice readouts for low-literacy field volunteers in regional languages.

---

## 📄 License
MIT — see [LICENSE](LICENSE).
