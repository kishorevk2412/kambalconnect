# KambalConnect — `<3`-Minute Hackathon Demo Script

**Target Duration:** `2:35` (leaves safe buffer under 3 minutes!)  
**Tone:** Warm, clear, confident, fast-paced.

---

### Pre-Recording Checklist (30 seconds)
- Close unrelated browser tabs; zoom browser to **100%–110%**.
- Open KambalConnect on the **Live Map** tab (All India view showing all 6 cities).
- Copy this sample Hinglish message (or just click the first sample chip during the demo):
  > *"Old Delhi station gate 2 ke paas 15 logon ko kambal aur garam chai chahiye, bahut thand hai"*

---

### Timed Script

#### **[0:00 – 0:25] The Hook & Problem** *(Show Live Map tab)*
> "Every winter across North and Central India, cold waves hit hard. Urgent help requests flood WhatsApp in Hindi, Hinglish, and English—like *'15 people outside Old Delhi station need blankets tonight.'* Those messages get buried, nobody knows which spot is already covered, and donors risk double-delivering while urgent cases get missed.  
> Meet **KambalConnect** — a live, AWS-powered hyperlocal cold-wave relief and *Rain Basera* night shelter coordinator."

#### **[0:25 – 0:55] Live Relief Map & Shelters** *(Pan/click Delhi NCR & Shelters tab)*
> "On the Live Map, red pulsing pins show critical unmet needs, amber shows high priority, green shows covered spots, and indigo markers are *Rain Basera* night shelters with live bed counts. Let's filter to **Delhi NCR** — click a pin — donors immediately see exact gaps like *12 blankets left* and can commit a partial or full pledge in seconds."

#### **[0:55 – 1:35] The Wow Moment — AI Multilingual Triage** *(Switch to AI Report tab)*
> "Here's where **Amazon Bedrock** makes a real difference. Instead of filling long forms during a cold wave, a volunteer pastes a raw Hinglish WhatsApp message."  
> *(Click the **Hinglish · Old Delhi** sample chip — or paste live — and click **Analyze & Auto-Fill Form**.)*  
> "In under a second, our FastAPI backend on AWS Lambda calls Amazon Bedrock, detects **Hinglish**, pulls out the landmark, coordinates, **15 people**, **critical urgency**, and recommends an immediate action. I click **Post Urgent Alert** — and the new pin drops live onto the map!"

#### **[1:35 – 2:00] Claim Pledge & Verify Delivery** *(Click Claim Pledge → switch to Impact & AWS)*
> "Now let's act as a donor: click **Claim Pledge**, commit 10 blankets, confirm — immediately the status switches to **Partially Covered**, preventing duplicate trips. And once dropped off, volunteers click **Mark Delivered** on the Impact tracker so everyone sees verified blankets delivered and meals served."

#### **[2:00 – 2:20] AI Drive Planner** *(Switch to Drive Planner tab → click Build Route)*
> "Got a car with 25 blankets and 30 meals? Our **Drive Planner** builds an urgency-weighted route on the map, a packing checklist, fog safety reminders, and a one-click **WhatsApp volunteer brief** ready to forward to a hostel or NGO group."

#### **[2:20 – 2:40] AWS Architecture & Close** *(Show Impact & AWS tab)*
> "Under the hood, KambalConnect is 100% serverless on AWS: static frontend on **S3 + CloudFront** (or **Amplify**), **API Gateway + Lambda** running **FastAPI**, three **On-Demand DynamoDB** tables, and **Amazon Bedrock** — all defined in a single **AWS SAM** template for zero-to-live deployment.  
> Because no one should freeze on an Indian winter night just because help didn't know where to go. Thank you!"

---

### Quick Judge Q&A Cheatsheet
- **Why Amazon Bedrock instead of regex?** Real-world WhatsApp messages mix Hindi, Hinglish, typos, and landmarks. Bedrock handles messy phrasing and generates volunteer action tips; our deterministic parser acts strictly as a resilient fallback + local dev mode.
- **How does it prevent double-delivery?** Every pin tracks `blankets_pledged` vs `blankets_needed` in DynamoDB and transitions atomically in the UI from `Unclaimed` → `Partially Covered` → `Claimed` → `Delivered`.
- **How much does it cost to run?** Nearly ₹0 on AWS Free Tier thanks to serverless Lambda, HTTP API Gateway, and DynamoDB `PAY_PER_REQUEST` billing.
- **How do you prevent fake/outdated pins?** Coordinators/volunteers mark deliveries verified, and every pin displays timestamps and reporter attribution. Next step: Amazon Cognito + OTP verification and SNS/WhatsApp webhook ingestion!
