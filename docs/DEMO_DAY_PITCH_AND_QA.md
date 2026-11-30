# Demo Day: 3-minute live pitch and Q&A preparation

Format: 3-minute live demo, then 2 minutes of judges' questions (AWS and Techfest judges at IIT Bombay).

## 3-minute live pitch
| Time | Do | Say |
|---|---|---|
| 0:00–0:25 | Home page | "64 lakh artisans in India have the skill but not the buyers. Marketplaces need English, catalogue photos and shipping, so they sell to middlemen at low prices. 90% of the people we surveyed can't find authentic makers. Sanjeevika fixes both sides, starting with the artisan." |
| 0:25–1:10 | For Artisans: dictate in Hindi, add a photo, create, publish, show the private link | "An artisan speaks in Hindi. Bedrock writes an honest bilingual listing and checks the photo; Rekognition screens it. In two minutes they're live, with a private page for buyer requests." |
| 1:10–1:40 | Buy: send a bulk order, then open the artisan's page | "A shop orders forty plates. The request reaches the artisan with zero commission, with one-tap call or WhatsApp. Polly reads requests aloud." |
| 1:40–2:20 | Trip planner (Jaipur + Jodhpur), map, Listen; then the Hindi switch | "Visitors are buyers too. The AI planner uses only verified places and puts a maker in every day, with real routes from Amazon Location Service. The whole site works in Hindi." |
| 2:20–3:00 | Impact page | "We measure income opportunities live: buyer requests, bulk orders, workshop bookings and maker visits. It's serverless on AWS and costs almost nothing when idle. Every purchase from a maker is a day's wage that stays in an artisan's home." |

## Likely questions and strong answers
**1. How is this different from Amazon Karigar, Flipkart Samarth, Tribes India or IndiaHandmade?**
Those are marketplaces. They need English listings, photography, shipping, GST and returns, so most village artisans can't use them. Sanjeevika is the step before a marketplace: get found by **speaking Hindi**, and let **buyers come to you** through direct requests, workshops and trips, with zero commission and no logistics.

**2. How will artisans find your app if they aren't online?**
Through craft clusters, cooperatives, NGOs and Common Service Centres. One field volunteer can list ten artisans in an afternoon, because listing is just speaking. Next on our roadmap is listing by phone call (IVR) for artisans without smartphones.

**3. How do you stop fake or low-quality listings?**
- The AI may only use facts the artisan gave, and it checks that the photo shows the craft.
- Rekognition blocks unsafe images.
- Community listings show "unverified" until reviewed.
- Three user reports hide a listing.
- Reviews earn a "Verified visit" badge only when posted within 1.5 km of the place (GPS checked on the server).

**4. How does the AI avoid hallucinating places?**
The planner may only return ids from our catalogue (retrieval-grounded). The server drops anything unknown or duplicated, keeps each day in the right city, fills thin days from the catalogue, and switches to a rules-based planner if Bedrock is down.

**5. Why these AWS services? What does it cost?**
- **Serverless,** so near-zero cost when idle: Lambda, API Gateway, DynamoDB within the free tier, and S3 + CloudFront.
- **Bedrock Nova Lite** is a low-cost multimodal model, and API throttling caps spending.
- **Cost per use:** roughly a fraction of a rupee per plan or listing.

**6. Some services are listed as fallbacks. Why?**
Our live deployment runs in an AWS Organizations account whose policy restricts Translate, Transcribe and Comprehend. We designed every AWS call with a fallback: Bedrock translates the site into Hindi, the browser handles dictation, and a built-in filter hides phone numbers. In a standard account the same code uses those services directly. It shows the app is resilient.

**7. How do you measure impact?**
Buyer requests, bulk orders, workshop bookings, maker visits in trip plans, visits to low-traffic towns and pledges are all logged in DynamoDB and published as CloudWatch metrics, which you can see on the Impact page. Next, we'll ask artisans to confirm sales so we can report real income.

**8. How do you make money (sustainability)?**
Artisans always pay nothing. Possible revenue: tourism boards and CSR partners sponsoring regions or crafts, featured workshops for tour operators, and B2B sourcing for hotels and corporate gifting.

**9. How does it scale beyond Rajasthan?**
The catalogue is data, not code: add a city file and it's live, including Hindi. Next are Kutch, Channapatna, Bhadohi and Chanderi, and more Indian languages.

**10. What about privacy?**
- An artisan's phone number is public only if they choose.
- Phone numbers typed into a story are hidden automatically.
- Buyer requests are visible only through the artisan's secret link.
- Photos are uploaded directly to private S3 and served through CloudFront.

**11. What was the hardest technical problem?**
Making AI dependable: grounding the planner in verified data, server-side validation, and graceful fallbacks for every AWS call, so a judge never sees a broken screen.
