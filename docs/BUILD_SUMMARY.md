# Build Summary: Sanjeevika (HeritageVerse)

**Team:** Roots & Code · **Live prototype:** https://d1vao490ujp7em.cloudfront.net/ · **Code:** https://github.com/rudrakshia30/aws-iitb · **Region:** ap-southeast-2 (Sydney)

**Problem:** India's 64 lakh artisans have the skill but not the buyers. Sanjeevika lets a craftsperson get buyers just by speaking in their own language. It then brings buyers to them: direct purchase requests, bulk orders, workshop bookings, and AI trip plans that visit a maker every day.

## Architecture
| Layer | AWS services |
|---|---|
| Web app (React + MapLibre, installable, works offline) | **Amazon S3** (hosting) + **Amazon CloudFront** (HTTPS CDN, private origin via Origin Access Control) |
| API | **Amazon API Gateway** (HTTP API, throttled to 10 requests/second) → **AWS Lambda** (Python 3.12, arm64), one function with 19 routes |
| Data | **Amazon DynamoDB**: catalogue, listings, buyer requests, reviews, pledges, trips, Hindi translation cache. Drafts expire automatically after 7 days (TTL). |
| AI and language | **Amazon Bedrock** (Amazon Nova Lite), **Amazon Polly**, **Amazon Rekognition**, **Amazon Location Service**, plus Amazon Translate, Amazon Transcribe and Amazon Comprehend with automatic fallbacks (see below) |
| Operations | **Amazon CloudWatch** (impact metrics and a dashboard), **AWS X-Ray** (request tracing), **AWS CloudFormation / SAM** (the whole stack in one template) |

## AWS services and why we use them
| Service | What it does in Sanjeevika | Why |
|---|---|---|
| **Amazon Bedrock (Nova Lite)** | (1) Writes an honest artisan listing from their words and photos, and checks the photos show the craft. (2) Plans multi-city trips using only our verified catalogue (RAG-style grounding), with a maker visit every day. (3) Snap & Discover: identifies a craft or monument from a photo. (4) Translates the site into Hindi when Amazon Translate isn't available. | One multimodal model for text and images, pay per use, no model hosting. |
| **Amazon Polly** (Kajal, Indian voice) | Reads stories, trip plans and an artisan's buyer requests aloud. | Accessibility for artisans with low literacy. |
| **Amazon Rekognition** | Blocks unsafe photos before they go public, and labels images for Snap & Discover. | Safe content without a moderation team. |
| **Amazon Location Service** | Real road routes, distances and drive times for every day of a trip. | Managed routing inside AWS. |
| **AWS Lambda + Amazon API Gateway** | A serverless JSON API with throttling. | Near-zero cost when idle, protected from abuse. |
| **Amazon DynamoDB** | All app data, including the private buyer-request inbox for each artisan. | Serverless, fast, and inside the always-free tier (5/5 provisioned capacity). |
| **Amazon S3 + Amazon CloudFront** | Website hosting. Photo and voice uploads go directly from the browser to S3 using presigned forms (type-checked, 8 MB limit). | Uploads never pass through Lambda; fast in India; buckets stay private. |
| **Amazon CloudWatch** | Impact metrics (buyer requests, bulk orders, workshop bookings, listings, maker visits, pledges) published from Lambda logs, plus a dashboard created by the template. | Measurable impact, live. |
| **AWS X-Ray** | Traces every API request across Bedrock, DynamoDB and the other services. | Finds slow or failing steps quickly. |
| **AWS CloudFormation (SAM)** | The whole stack in one template; one command deploys it (`scripts/deploy.sh`). | Reproducible and easy to tear down. |

## Resilient by design: automatic fallbacks
Our live deployment runs in an AWS Organizations account whose policy allows only one region and blocks some services. Every feature still works because each AWS call has a fallback:

| Service | What it's for | If it isn't available |
|---|---|---|
| **Amazon Translate** | Hindi version of the whole site, every listing and every itinerary | **Amazon Bedrock** translates instead, in parallel batches, and the result is cached in DynamoDB. This is how the live site runs today. |
| **Amazon Transcribe** | Turns recorded voice notes into text (Hindi/English, automatic detection) | Artisans use live dictation in the browser ("🎤 हिन्दी में बोलें"), and the text then goes through Bedrock as usual. |
| **Amazon Comprehend** | Hides personal details in public text, blocks abusive reviews, detects sentiment, tags listings | A built-in filter still hides phone numbers, and Bedrock's listing rules never publish contact details. |
| **Amazon Bedrock** | AI planner and listing writer | A rules-based planner (by interest, distance and time of day, with a maker every day) and a listing built from the artisan's own words. The page says clearly which one was used. |

In an unrestricted account, all of these services are used directly. No code changes are needed.

## How we built it
1. **Problem first.** We started from our SIH research and our own 103-person survey (90% struggle to find authentic local experiences; 82% would use one platform). We focused on the artisan's real pain: a daily income crisis caused by being invisible to buyers.
2. **Artisan-first product.**
   - Voice listing in 2 minutes.
   - Buyer requests (buy, bulk, workshop, custom) arriving on a private artisan page with one-tap call and WhatsApp.
   - Workshops, fundraisers for at-risk crafts, and a government-scheme guide.
   - AI trip plans that send visitors to makers.
   - Geo-verified reviews and community reporting.
   - A full Hindi site.
3. **Real data.** 6 Rajasthan destinations, 78 places, 23 craft traditions (7 GI-tagged) and 12 festivals and fairs. Every item has a description, tips, best time and visit length. Photos are loaded live from Wikimedia Commons with credit.
4. **AI guardrails.**
   - The planner may only pick catalogue ids. The server removes invented or duplicate stops, keeps each day in the right city, and fills thin days.
   - The listing AI may only use facts the artisan gave.
   - Personal details are removed before anything is translated or stored.
5. **Testing.** 17 unit tests for the planning and validation logic. A local test of every API route with all AWS services switched off proves the fallbacks work. End-to-end checks on the live CloudFront site.

## Cost control
Serverless only, API throttling, DynamoDB within the always-free tier, drafts that expire after 7 days, cached translations, in-browser photo compression, and an AWS Free plan account (it can't be charged beyond its free credits).
