# Sanjeevika (HeritageVerse)

> *"When a craft finds a buyer, a family finds its livelihood."*

**India's 64 lakh artisans have the skill, but not the buyers.** Sanjeevika lets a craftsperson get listed just by **speaking in their own language**. It then brings buyers straight to them: purchase requests, bulk orders from shops and hotels, workshop bookings, and AI trip plans that visit a maker every day. Sanjeevika takes **zero commission**.

| | |
|---|---|
| **Live prototype** | https://d1vao490ujp7em.cloudfront.net/ |
| **Built for** | Campus to Cloud Hackathon sponsored by AWS (Techfest 2026-27, IIT Bombay) |
| **Team** | Roots & Code |
| **Pilot** | 6 Rajasthan destinations: Jaipur, Jodhpur, Udaipur, Jaisalmer, Bundi, Shekhawati |
| **Stack** | 100% serverless on AWS (Free Tier), deployed with one AWS SAM template |

---

## Table of contents
1. [The problem](#1-the-problem)
2. [Who it is for](#2-who-it-is-for)
3. [What Sanjeevika does](#3-what-sanjeevika-does-features)
4. [Architecture](#4-architecture)
5. [AWS services in detail](#5-aws-services-in-detail)
6. [Resilience: automatic fallbacks](#6-resilience-automatic-fallbacks)
7. [How the AI is kept honest](#7-how-the-ai-is-kept-honest)
8. [Data model](#8-data-model-amazon-dynamodb)
9. [API reference](#9-api-reference)
10. [Security and privacy](#10-security-and-privacy)
11. [Cost control](#11-cost-control-aws-free-tier)
12. [Repository layout](#12-repository-layout)
13. [Run locally](#13-run-locally-no-aws-needed)
14. [Deploy to AWS](#14-deploy-to-aws)
15. [Testing](#15-testing)
16. [Roadmap](#16-roadmap)

---

## 1. The problem
- **Livelihoods are at stake.** India has about **64.66 lakh handloom and handicraft artisans** *(as cited in our research)*. Their daily struggle is not skill; it is **finding buyers every day**.
- **Marketplaces don't fit them.** Online marketplaces expect English listings, catalogue photography, shipping, GST, returns and waiting for payouts. Most village and old-city artisans can't manage this, so online they don't exist.
- **Middlemen take the margin.** Without their own buyers, artisans sell to traders at low prices, while copies sell to tourists.
- **The demand is real.** In our own survey of **103 people**:
  - **90%** struggle to find authentic local experiences (36% often, 54% sometimes).
  - **82%** would use one platform to discover crafts and makers.
- **Traditions disappear** when income stops and the next generation leaves the craft.

This is an **everyday economic problem**, not a tourism nice-to-have.

## 2. Who it is for
1. **Artisans and craftspeople (primary users):** potters, block printers, weavers, lac-bangle makers, painters, puppeteers, folk musicians.
2. **Buyers who want to pay makers directly:**
   - Travellers
   - Shops and boutiques
   - Hotels and corporate gifting
   - Designers
   - Students who want to learn a craft
3. **NGOs, craft clusters and government:** a live view of where buyers are reaching artisans, and which crafts still need help.

## 3. What Sanjeevika does (features)
The tabs are ordered around the artisan: **Explore → Workshops → Buy → Fundraisers → For Artisans → Trip Planner → Snap & Discover → Impact**.

### For artisans
| Feature | How it works |
|---|---|
| **List a craft by speaking** | The artisan speaks in Hindi or English (live dictation, or a recorded voice note) and adds up to 3 photos.<br>• Bedrock writes an honest bilingual listing.<br>• Rekognition screens the photos.<br>• Personal details are hidden automatically. |
| **Private buyer-request page** | Publishing returns a secret link (`/my/<id>?k=<token>`). On it the artisan sees every buyer request, with one-tap **Call / WhatsApp / Email**, and can have Polly **read the requests aloud**. |
| **"How we help you earn" + scheme guide** | Six ways the platform creates income, plus summaries of **PM Vishwakarma**, the **Artisan Pehchan card** and **GI tags**, with links to the official sites. |
| **Zero commission** | Buyers contact and pay the artisan directly. |

### For buyers
| Feature | How it works |
|---|---|
| **Buy from artisans** | Every artisan and craft page has a **"Buy directly from the maker"** form with 4 request types: buy a piece, bulk/shop order, workshop booking, custom order. |
| **Workshops** | Hands-on classes with makers ("Book a workshop"), plus a **fairs and festivals tracker** (12 events by month) showing where artisans sell. |
| **AI trip planner** | Pick cities (multi-city), days, pace, group and interests.<br>• Bedrock builds a day-by-day plan using **only verified places**, with **a maker visit every day**.<br>• Amazon Location Service adds real road routes.<br>• Also: weather-aware (7-day forecast), and an option to favour **low-traffic towns** (Bundi, Shekhawati, hidden gems).<br>• Plans can be shared by link, printed, and listened to with Polly. |
| **Explore** | 78 places + 23 craft traditions + artisan listings across 6 cities, with search, category filters, grid or map view, and city intros. Every item has a description, tip, best time and visit length. |
| **Snap & Discover** | Take a photo of a pot, a painted wall or a fort. Rekognition and Bedrock find the matching craft or monument in the catalogue. |
| **Geo-verified reviews** | Star reviews get a **"Verified visit"** badge only if posted within 1.5 km of the place (GPS, checked on the server). |

### For the community
| Feature | How it works |
|---|---|
| **Fundraisers** | 5 at-risk crafts (Koftgari, Kathputli, Shekhawati fresco, Manganiyar instruments, Bundi painting) with goals and pledges. *Pledges are intentions only; no money is collected in this prototype.* |
| **Community moderation** | Any listing or review reported by 3 people is hidden until checked. |
| **Impact: platform progress** | Live totals:<br>• Artisans listed, buyer requests, bulk orders, workshop bookings.<br>• Maker visits in trip plans, low-traffic visits, pledges, reviews.<br>• Charts by city and craft, and "crafts that still need buyers". |

### Accessibility and inclusion
- **The whole site in Hindi** from a dropdown in the top-right: about 300 interface strings, plus all catalogue content translated on the server.
- **Read aloud** with Polly's Indian voice (Kajal), for low-literacy users.
- **Mobile-first**, works on slow phones, and **installable with offline support** (a service worker caches the app and catalogue).

---

## 4. Architecture
```
                         ┌──────────────────────────────────────────────┐
  Browser (React + Vite) │ Amazon CloudFront (HTTPS CDN, OAC)           │
  MapLibre · Web Speech  │   ├── default  →  S3 site bucket (private)   │
  Service worker (PWA)   │   └── /media/* →  S3 media bucket (private)  │
        │                └──────────────────────────────────────────────┘
        │  presigned POST (photos, voice notes go straight to S3)
        │
        │  JSON API
        ▼
  Amazon API Gateway (HTTP API, CORS, throttled 10 rps / burst 20)
        │
        ▼
  AWS Lambda (Python 3.12, arm64, X-Ray tracing)  ── one function, 19 routes
        │
        ├── Amazon DynamoDB ........ catalogue, listings, buyer requests, reviews, pledges, trips, cache
        ├── Amazon Bedrock ......... Nova Lite: listings, trip planning, Snap & Discover, translation fallback
        ├── Amazon Polly ........... read-aloud (Kajal, hi-IN / en-IN)
        ├── Amazon Rekognition ..... photo moderation + labels
        ├── Amazon Location ........ road routes (Routes API v2)
        ├── Amazon Translate ....... Hindi (falls back to Bedrock)
        ├── Amazon Transcribe ...... voice notes → text (falls back to browser dictation)
        ├── Amazon Comprehend ...... PII, toxicity, sentiment, key phrases (falls back to built-in filters)
        └── Amazon CloudWatch ...... logs, impact metrics (Embedded Metric Format), dashboard

  Everything above is defined in one AWS SAM / CloudFormation template: backend/template.yaml
```

### Request flow examples
**An artisan creates a listing:**
1. The browser compresses the photos.
2. `POST /uploads` returns presigned S3 forms, and the browser uploads directly to S3.
3. Optionally, `POST /transcribe` (Transcribe) for a recorded voice note.
4. `POST /artisans/draft`, where Lambda:
   - reads the photos from S3,
   - screens them with **Rekognition**,
   - asks **Bedrock** for a listing and photo check (text + images),
   - hides personal details (**Comprehend** plus a filter),
   - translates to Hindi (**Translate**, or Bedrock),
   - saves a draft in **DynamoDB** (expires after 7 days).
5. `POST /artisans` publishes it and returns the artisan's private link.

**A traveller plans a trip:**
1. `POST /plan`, and Lambda:
   - splits the days across the chosen cities,
   - sends the verified catalogue to **Bedrock**,
   - validates every returned id on the server,
   - computes road routes with **Amazon Location Service**,
   - adds travel legs between cities,
   - stores a shareable trip in **DynamoDB**,
   - publishes metrics to **CloudWatch**.

**A buyer sends a request:**
1. `POST /enquiries`: a toxicity check (**Comprehend**), then the request is stored privately for the artisan (**DynamoDB**), and **CloudWatch** metrics are published.
2. The artisan opens `GET /enquiries/{id}?k=<token>` on their private page.

---

## 5. AWS services in detail
Sanjeevika uses **15 AWS services**. Each one has a clear job.

### 5.1 Amazon Bedrock (Amazon Nova Lite): the AI brain
- **What it does in Sanjeevika:**
  1. **Listing writer.** Takes the artisan's words (transcript, dictation or typed text) plus up to 3 photos and returns structured JSON: title, tagline, story, process steps, materials, what visitors can do, and a **photo check** (does the photo really show this craft, and with what confidence). It may only use facts the artisan gave.
  2. **Trip planner.** Receives the traveller's cities, days, pace, group, weather and interests, plus the **verified catalogue as JSON lines** (retrieval-grounded), and returns a day-by-day plan using catalogue ids only, with Morning/Afternoon/Evening slots and a maker visit every day.
  3. **Snap & Discover.** Receives a photo plus the labels Rekognition found, and picks the matching catalogue items.
  4. **Translation fallback.** When Amazon Translate isn't available, it translates the site into Hindi in parallel batches of 8 strings, and the result is cached.
- **How it's called:** the Bedrock Runtime **Converse API** (`bedrock-runtime:Converse`), with multimodal content blocks (text + image bytes). If the reply isn't valid JSON, it retries once.
- **Model ids:** if a model id isn't accepted in a region, the Lambda automatically tries the in-region id and then the regional inference profile (`amazon.nova-lite-v1:0`, `apac.` / `us.` profiles), so the same code runs in any region.
- **Why Nova Lite:** one low-cost multimodal model for text and images, pay per use, no servers to host.
- **Code:** `backend/src/app.py` (`converse`, `ask_model_json`, `route_artisan_draft`, `route_plan`, `route_identify`, `bedrock_translate_chunk`).

### 5.2 AWS Lambda: the whole backend
- **What it does:** a single Python 3.12 function (`app.handler`) serves all 19 API routes.
- **Configuration:**
  - `arm64` (Graviton: cheaper and faster)
  - 512 MB memory, 29-second timeout (just inside API Gateway's 30-second limit)
  - X-Ray tracing on
- **Efficiency:**
  - The catalogue is cached in memory for 60 seconds to protect DynamoDB capacity.
  - AWS clients are created once per container.
  - Parallel threads are used for batch translation.
- **Why:** pay per request and zero cost when idle. It fits the always-free tier (1M requests per month).
- **Code:** `backend/src/app.py` (handler and routes) and `backend/src/logic.py` (pure, unit-tested planning, validation and parsing logic).

### 5.3 Amazon API Gateway (HTTP API)
- **What it does:** the public HTTPS front door to Lambda.
- **Configuration:**
  - CORS for the website
  - Throttling: **10 requests/second, burst 20**, which protects the AI budget from abuse
  - 19 routes declared in the template
- **Why HTTP API:** cheaper and simpler than REST APIs, with built-in CORS and throttling.

### 5.4 Amazon DynamoDB
- **What it does:** stores all app data in one table:
  - the curated catalogue (places, crafts, festivals, fundraisers)
  - artisan listings and drafts
  - buyer requests (private per artisan)
  - reviews, pledges, shareable trips
  - the Hindi translation cache
- **Configuration:**
  - **Provisioned 5 read / 5 write units** (inside the always-free 25/25)
  - **TTL** on the `ttl` attribute: drafts auto-delete after 7 days, trips after 180 days
- **Seeding:** on first use (and whenever the catalogue version changes), the Lambda writes the catalogue from `backend/src/seed/rajasthan.json` and removes outdated items.
- **Why:** serverless, single-digit-millisecond reads, no maintenance.

### 5.5 Amazon S3
- **Two private buckets:**
  1. **Site bucket:** the built React app.
  2. **Media bucket:** artisan photos, voice notes (`media/uploads/...`) and Transcribe output (`transcripts/`, deleted automatically after 7 days by a **lifecycle rule**).
- **Direct uploads:** `POST /uploads` returns **presigned POST forms** that lock the content type and limit size to **8 MB**, so photos and audio go straight from the browser to S3 without passing through Lambda.
- **Why:** cheap, durable storage. Direct uploads keep Lambda fast and inexpensive.

### 5.6 Amazon CloudFront
- **What it does:** the HTTPS CDN for the website, with two origins:
  - default → site bucket
  - `/media/*` → media bucket (artisan photos)
- **Configuration:**
  - **Origin Access Control (OAC):** both buckets stay private, and only CloudFront can read them.
  - Managed `CachingOptimized` policy, compression on, HTTP→HTTPS redirect.
  - **Single-page app routing:** 403/404 return `index.html`.
- **Why:** fast pages in India, free HTTPS, and private storage.

### 5.7 Amazon Polly
- **What it does:** reads stories, trip plans and an artisan's buyer requests aloud (`POST /speak`).
- **Voice:** **Kajal** (neural), with **Aditi** (standard) as a fallback, in `hi-IN` or `en-IN`. It returns MP3, which the browser plays.
- **Why:** accessibility for artisans and users with low literacy, and convenience for travellers.

### 5.8 Amazon Rekognition
- **What it does:**
  1. **Photo moderation:** `DetectModerationLabels` (minimum confidence 80%) blocks unsafe images before a listing can be created.
  2. **Image labels:** `DetectLabels` describes what's in a photo. The labels are shown in the photo check and feed **Snap & Discover**, with a keyword-matching fallback if Bedrock is unavailable.
- **Why:** safe public content without a human moderation team.

### 5.9 Amazon Location Service
- **What it does:**
  - **Routes API v2** (`geo-routes:CalculateRoutes`, car, simple line geometry) gives the real road route, distance and drive time for each day of a trip.
  - Optionally, an **API key** for Amazon map tiles. When no key is configured, the map uses OpenStreetMap tiles.
- **Why:** managed mapping and routing inside AWS. If routing fails, the planner falls back to a straight-line estimate (× 1.3).

### 5.10 Amazon Translate
- **What it does:** Hindi versions of:
  - the catalogue (`GET /catalog?lang=hi`), translated once and cached in DynamoDB
  - each detail page (`POST /translate` with an `id`), cached on the item
  - itineraries and any text (`POST /translate` with `texts`)
  - every new artisan listing
- **Fallback:** if Translate is denied in the account, the Lambda switches to **Bedrock translation** automatically for the rest of its run.

### 5.11 Amazon Transcribe
- **What it does:** turns a recorded voice note into text with **automatic language identification** (`hi-IN` / `en-IN`). The job reads the audio from S3 and writes the transcript back to S3. The browser polls `GET /transcribe/{job}`.
- **Fallback:** live dictation in the browser (Web Speech API, "🎤 हिन्दी में बोलें"). The dictated text goes through the same Bedrock listing flow.

### 5.12 Amazon Comprehend
- **What it does:**
  - **PII detection** (`DetectPiiEntities`): hides phone numbers, emails and ID numbers in public listing text and reviews.
  - **Toxicity detection** (`DetectToxicContent`): blocks abusive reviews and buyer messages.
  - **Sentiment** (`DetectSentiment`, Hindi and English): review sentiment for the Impact page.
  - **Key phrases** (`DetectKeyPhrases`): automatic tags on artisan listings.
- **Fallback:** a built-in phone-number filter always runs, and Bedrock's listing rules never publish contact details.

### 5.13 Amazon CloudWatch
- **Logs:** a Lambda log group with 14-day retention.
- **Custom metrics:** published with **Embedded Metric Format** (just a structured log line, no extra API calls) under the namespace `Sanjeevika`. There are 10 metrics:

  `BuyerEnquiries`, `BulkEnquiries`, `WorkshopRequests`, `ListingsPublished`, `MakerVisitsPlanned`, `LowTrafficStopsPlanned`, `TripsPlanned`, `ReviewsPosted`, `GeoVerifiedReviews`, `Pledges`
- **Dashboard:** `<stack>-impact`, created by the template, shows "Artisan income: buyers reached", engagement, and Lambda health (invocations, errors, throttles, p90 latency). Its link is printed by the deploy script.
- **Why:** measurable impact and operational health, within the free tier (10 custom metrics, 3 dashboards).

### 5.14 AWS X-Ray
- **What it does:** active tracing on the Lambda function, so every request is traced across Bedrock, DynamoDB, S3 and the other services.
- **Why:** quickly find slow or failing steps. Free tier: 100,000 traces per month.

### 5.15 AWS CloudFormation / AWS SAM
- **What it does:** `backend/template.yaml` defines the whole stack:
  - the table and both buckets
  - CloudFront and OAC, with bucket policies
  - the HTTP API and the Lambda function with least-privilege IAM policies
  - the log group, the optional map key, and the CloudWatch dashboard
- **One-command deploy:** `scripts/deploy.sh` (CloudShell, Linux, macOS) or `scripts/deploy.ps1` (Windows). Each one packages the template, deploys or updates the stack, builds the website, uploads it, invalidates CloudFront, and warms up the catalogue and the Hindi translations.
- **Why:** reproducible infrastructure as code. The stack can be recreated in any account, or removed completely.

---

## 6. Resilience: automatic fallbacks
Every AWS call can fail without breaking the page. Our live deployment runs in an AWS Organizations account that allows one region and blocks some services, and the site still works fully:

| Service | Used for | If it isn't available |
|---|---|---|
| Amazon Translate | Hindi content | **Amazon Bedrock** translates instead, cached in DynamoDB *(this is how the live site runs)* |
| Amazon Transcribe | Voice-note transcription | **Live dictation** in the browser |
| Amazon Comprehend | PII, toxicity, sentiment, tags | A **built-in phone filter**; the other checks are skipped |
| Amazon Bedrock | Planner and listing writer | **Rules-based planner** (by interests, distance, time of day, a maker every day) and a listing in the artisan's own words. The page says which was used |
| Amazon Location Service | Road routes and map | Straight-line estimate; OpenStreetMap tiles |
| Amazon Rekognition | Moderation and labels | Skipped (the listing is still marked unverified) |

In a standard AWS account, all services are used directly. No code changes are needed.

## 7. How the AI is kept honest
- **Grounded planning:** the planner sees only our verified catalogue and must return catalogue ids. The server (`logic.validate_itinerary`):
  - drops unknown or duplicate ids
  - keeps each day in the right city
  - caps the number of stops
  - fills thin days from the catalogue
- **Honest listings:** the system prompt allows only facts the artisan stated or that are visible in the photos (no invented prices, awards or family history). General facts about how a craft is made are allowed.
- **Transparency:** each plan shows whether it was "AI-generated (Amazon Bedrock)" or a "Smart-rules itinerary". Each listing shows whether the photo check passed.
- **Timeouts:** Bedrock calls have a 20-second read timeout, so a slow model can never break the page; the app falls back instead.

## 8. Data model (Amazon DynamoDB)
A single table with partition key `id`. Item types:

| `type` | Id pattern | Contents |
|---|---|---|
| `place` | `jai-amer-fort` | Curated heritage, food, craft-bazaar, hidden-gem and culture places |
| `craft` | `c-jai-blue-pottery` | Curated craft traditions (GI flag, story, process, materials, workshops) |
| `artisan` | `a-<id>` | Published community listing (+ private `owner_token`, never returned by the public API) |
| `draft` | `d-<id>` | Unpublished listing (expires after 7 days) |
| `itinerary` | `t-<id>` | Shareable trip plan with routes (expires after 180 days) |
| `enquiries` | `enq-<itemId>` | Buyer requests for one artisan or craft (private) |
| `reviews` | `rv-<itemId>` | Reviews with rating, geo-verified flag, sentiment, report count |
| `fundstat` | `fund-<fundId>` | Pledge totals and supporter counts |
| `i18n` | `i18n-hi-<version>` | Cached Hindi translations of the catalogue |
| `meta` | `meta-seed` | Catalogue version (triggers re-seeding) |

The catalogue file `backend/src/seed/rajasthan.json` has 6 cities, 78 places, 23 crafts (7 GI-tagged), 12 festivals and fairs, and 5 fundraisers. Place photos are loaded at runtime from **Wikipedia / Wikimedia Commons** (free licences, credited on every photo).

## 9. API reference
Base URL: the `ApiUrl` output of the stack. All requests and responses are JSON.

| Method | Path | Purpose | AWS services |
|---|---|---|---|
| GET | `/health` | Status, region, active model | — |
| GET | `/catalog?city=all&lang=hi` | Cities, places, crafts, listings, festivals, fundraisers (+ Hindi) | DynamoDB, Translate/Bedrock |
| GET | `/items/{id}` | One place, craft, listing or trip | DynamoDB |
| POST | `/translate` | Translate an item (`id`) or a list of `texts` | Translate/Bedrock, DynamoDB |
| POST | `/speak` | Text → MP3 (base64) | Polly |
| POST | `/uploads` | Presigned S3 upload forms (images and audio, ≤ 8 MB) | S3 |
| POST | `/transcribe` | Start transcribing a voice note | Transcribe, S3 |
| GET | `/transcribe/{job}` | Poll the transcription result | Transcribe, S3 |
| POST | `/artisans/draft` | Create an AI listing draft | Bedrock, Rekognition, Comprehend, Translate, S3, DynamoDB |
| POST | `/artisans` | Publish a draft → listing + private link | DynamoDB, CloudWatch |
| POST | `/plan` | AI multi-city trip plan | Bedrock, Location, DynamoDB, CloudWatch |
| POST | `/enquiries` | Buyer → artisan request (buy, bulk, workshop, custom) | Comprehend, DynamoDB, CloudWatch |
| GET | `/enquiries/{id}?k=` | The artisan's private request inbox | DynamoDB |
| GET / POST | `/reviews/{id}`, `/reviews` | Read or post reviews (GPS verified) | Comprehend, DynamoDB, CloudWatch |
| POST | `/flag` | Report a listing or review | DynamoDB |
| POST | `/identify` | Snap & Discover (photo → catalogue matches) | Rekognition, Bedrock, S3 |
| POST | `/pledge` | Pledge support to a fundraiser | DynamoDB, CloudWatch |
| GET | `/insights` | Platform progress for the Impact page | DynamoDB |

## 10. Security and privacy
- **Least-privilege IAM:** the Lambda can only use its own table and media bucket, plus the specific AI actions it needs.
- **Private storage:** both S3 buckets block public access and are served only through CloudFront (OAC).
- **Uploads:** presigned forms lock the file type and size, and expire after 10 minutes.
- **Personal data:**
  - An artisan's phone number is public only if they tick "Show my number".
  - Phone numbers typed into stories or reviews are hidden **before** anything is stored or translated.
  - Buyer requests are readable only with the artisan's secret link.
- **Abuse protection:** API throttling, Rekognition moderation, Comprehend toxicity checks, and community reporting (3 reports hide an item).
- **No secrets in code:** the website reads its API address from a runtime `config.json` written at deploy time.

## 11. Cost control (AWS Free Tier)
- Serverless everywhere: nothing runs when nobody is using the site.
- DynamoDB is provisioned inside the always-free tier, and Lambda and API Gateway use far less than their free limits.
- API throttling caps AI spending, and Bedrock Nova Lite costs a fraction of a rupee per plan or listing.
- Translations are cached, so each text is translated only once.
- Photos are compressed in the browser before upload, and drafts and transcripts are deleted automatically.
- Deployed on an AWS **Free plan** account. Set a **zero-spend budget** alert in AWS Budgets.

## 12. Repository layout
```
backend/
  template.yaml            AWS SAM: every AWS resource (table, buckets, CloudFront, API, Lambda, IAM, dashboard)
  src/app.py               Lambda handler: 19 routes, AWS calls, fallbacks, metrics
  src/logic.py             pure logic: itinerary validation, rules planner, routing estimate, JSON parsing
  src/seed/rajasthan.json  curated catalogue: 6 cities, 78 places, 23 crafts, 12 festivals, 5 fundraisers
  tests/test_logic.py      unit tests
frontend/
  src/App.jsx              header (logo, quote, language dropdown), tabs, routes
  src/pages/               Explore, Activity (Workshops), Crafts (Buy), Support (Fundraisers), ListCraft (For Artisans),
                           MyRequests, Planner, Discover, Impact, Detail, Trip
  src/components/          Brand (logo + illustrated skyline), EnquiryBox, Itinerary, MapView, Photo, ItemCard,
                           ArtisanGuide, ListenButton, VoiceRecorder
  src/i18n.jsx, src/hi.js  English/Hindi system (about 300 Hindi interface strings)
  src/demo.js              demo mode: the full UI without AWS (uses the seed data)
  public/sw.js             service worker (offline mode), manifest.webmanifest (installable app)
scripts/
  deploy.sh                one-command deploy (AWS CloudShell / Linux / macOS)
  deploy.ps1               one-command deploy (Windows PowerShell)
docs/                      idea brief, build summary, demo video script, submission steps, Demo Day Q&A
```

## 13. Run locally (no AWS needed)
```bash
cd frontend
npm install
npm run dev
```
Open http://localhost:5173. With an empty `apiUrl` in `frontend/public/config.json`, the app runs in **demo mode**: the real UI with the full catalogue, using browser storage and a rules-based planner instead of AWS.

## 14. Deploy to AWS
**Option A: AWS CloudShell** (easiest, nothing to install)
1. Open the AWS Console, choose your region, and open CloudShell.
2. **Actions → Upload file →** a zip of this repository.
3. Run:
```bash
unzip -o heritageverse-deploy.zip && cd aws-iitb && bash scripts/deploy.sh
```
The script uses the CloudShell region automatically and picks the right Nova Lite model id. It prints the live URL and the CloudWatch dashboard link. Re-running it updates the same stack, and the URL stays the same.

**Option B: Windows PowerShell** (needs the AWS CLI v2 and Node.js 18+)
```powershell
aws login
.\scripts\deploy.ps1 -Region us-east-1
```
**Before deploying:**
- Make sure **Amazon Nova Lite** is available in your region (Bedrock console → Model catalog).
- Set a **zero-spend budget** alert.

**To remove everything:**
```bash
aws cloudformation delete-stack --stack-name heritageverse
```
Empty the two buckets first if the delete is blocked.

## 15. Testing
```bash
python -m unittest discover -s backend/tests -v
```
- **17 unit tests** cover: JSON extraction from model replies, multi-city day allocation, itinerary validation (unknown, wrong-city and duplicate stops), topping up thin days, the rules planner (one maker per day, pace), the routing estimate, Devanagari detection, listing sanitising, and catalogue integrity.
- **Local backend smoke test:** we also run every API route locally with **all AWS services switched off**, to prove every fallback works. This includes Hindi via the Bedrock fallback, the artisan's private link (a wrong link is rejected), and making sure phone numbers never leak.
- **End-to-end:** the live CloudFront site was checked against the real AWS services.

## 16. Roadmap
- Payments to verified artisan bank accounts (for orders, workshops and fundraisers).
- **Listing by phone call (IVR)** for artisans without smartphones.
- More Indian languages and states (Kutch, Channapatna, Bhadohi, Chanderi).
- Artisan-confirmed sales, to report real income generated.
- AR views of monuments, and a festival notification service.

---
Built with ❤️ for India's artisans by **Team Roots & Code**: Campus to Cloud Hackathon sponsored by AWS, Techfest 2026-27.
