# Sanjeevika

**64 lakh artisans. One everyday struggle: finding buyers.** Sanjeevika lets craftspeople get buyers just by speaking in their own language. Buyers (travellers, shops, hotels) send requests straight to the maker, book workshops, and get AI trip plans that *route them to those workshops*, so 100% of the money reaches the people who keep the craft alive.

Built for the **Campus to Cloud Hackathon (Techfest IIT Bombay × AWS)** by Team Roots & Code. Pilot: six Rajasthan destinations (Jaipur, Jodhpur, Udaipur, Jaisalmer, Bundi, Shekhawati).

> Curated entries are real places and craft traditions. Community listings by artisans are marked unverified until reviewed.

## The problem
- India has about **64.66 lakh handloom and handicraft artisans**. Most can't write an English listing, so travellers never find them and buy mass-made copies at tourist shops instead.
- In our survey of **103 people**, **90%** said they struggle to find authentic local experiences, and **82%** would use one platform to discover heritage, crafts and makers.

## What it does
| Flow | How it works | AWS |
|---|---|---|
| **Voice-first artisan listing** | The artisan records a voice note in Hindi or English and adds 1–3 photos. AI writes an honest bilingual listing and checks that the photos really show the craft. | S3 (presigned uploads) → Transcribe → Bedrock (Nova, multimodal) → Translate → DynamoDB |
| **AI trip planner that meets the makers** | Pick cities (multi-city), days, pace and interests: Bedrock builds a day-by-day plan only from our catalog, with Morning/Afternoon/Evening slots, travel legs between cities, a maker visit every day and real road routes. A rules-based backup planner keeps it working if the AI is unavailable. | Bedrock → server-side validation → Amazon Location Service routes → DynamoDB (shareable trip link) |
| **Explore + listen** | Map of artisans, heritage sites, markets and food trails. Every story is available in Hindi and can be played aloud. | Location Service maps, Translate (cached), Polly (Kajal, Indian voice) |

## Architecture
```
Browser (React + MapLibre)
   │  static site + artisan photos            │ JSON API
   ▼                                          ▼
CloudFront ── S3 (site)                API Gateway (HTTP API, throttled)
     └─────── S3 (media/*)  ◄── presigned POST ──┐  │
                                                 │  ▼
                                           AWS Lambda (Python)
           ┌────────────┬──────────────┬─────────┼──────────────┬───────────────┐
           ▼            ▼              ▼         ▼              ▼               ▼
      Transcribe     Bedrock       Translate   Polly     Location Service    DynamoDB
     (hi-IN/en-IN)  (Nova Lite)    (hi⇄en)   (Kajal)    (routes + tiles)   (catalog, trips)
```
Everything is one CloudFormation/SAM stack (`backend/template.yaml`), sized for the AWS Free Tier: on-demand serverless, a 5/5 RCU/WCU DynamoDB table, API throttling, drafts that auto-expire after 7 days (TTL), and transcripts deleted after 7 days.

## Repository layout
```
backend/
  template.yaml        all AWS resources (SAM)
  src/app.py           Lambda API (routes listed at the top of the file)
  src/logic.py         pure helpers (JSON parsing, itinerary validation, routing fallback)
  src/seed/rajasthan.json pilot catalog: 6 cities, 78 places, 23 craft traditions
  tests/               unit tests (python -m unittest discover -s backend/tests)
frontend/              React + Vite web app (demo mode works without AWS)
scripts/deploy.ps1     one-command deploy to your AWS account
docs/                  idea brief, build summary, demo video script, submission checklist
```

## Run locally (demo mode, no AWS needed)
```powershell
cd frontend
npm install
npm run dev
```
Open http://localhost:5173. With an empty `apiUrl` in `frontend/public/config.json`, the app runs in **demo mode**: the real UI with the seed data, and placeholders instead of AI calls.

## Deploy to AWS
1. Install the AWS CLI: `winget install -e --id Amazon.AWSCLI`, then reopen PowerShell.
2. Create an access key for an IAM user (or use `aws configure sso`) and run `aws configure` (region `us-east-1`).
3. In the Bedrock console (us-east-1), make sure **Amazon Nova Lite** is available to your account.
4. From the repo root, run:
   ```powershell
   .\scripts\deploy.ps1
   ```
   The script checks Bedrock access, deploys the stack, builds the site, uploads it, and prints your live URL.

To use the Mumbai region instead: `.\scripts\deploy.ps1 -Region ap-south-1 -ModelId apac.amazon.nova-lite-v1:0` (check which models are available there first).

**Cost safety:** set a budget alert (Billing → Budgets → zero-spend or $5 budget) before deploying.

## Tests
```powershell
python -m unittest discover -s backend/tests -v
```

## Design decisions
- **Voice-first for artisans.** The person with the knowledge shouldn't need English or typing skills.
- **No invented facts.** The listing prompt only allows what the artisan said or what the photos show. The planner can only pick catalog ids, and the server drops anything else.
- **Discovery, not a marketplace.** No payments in the app, so artisans keep everything they earn and the MVP has no payment risk.
- **Privacy.** An artisan's phone number is shown only if they tick "show my number". It's never returned by the API otherwise.

## Roadmap
More cities and craft clusters, visitor reviews verified by location, a festival and workshop calendar, and phone-call listing for artisans without smartphones.
