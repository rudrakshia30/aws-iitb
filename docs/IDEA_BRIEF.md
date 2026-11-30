# Idea Brief: Sanjeevika (HeritageVerse)

**Team:** Roots & Code · **Hackathon:** Campus to Cloud Hackathon (Techfest IIT Bombay × AWS) · **Live prototype:** https://d1vao490ujp7em.cloudfront.net/ · **Code:** https://github.com/rudrakshia30/aws-iitb

> *"When a craft finds a buyer, a family finds its livelihood."*

## The problem: artisans have the skill, but not the buyers
India has about **64.66 lakh handloom and handicraft artisans** *(as cited in our research)*. For most of them, the daily struggle is not skill. It's **finding buyers, every single day**.

- **Marketplaces are built for a different kind of seller.** Online marketplaces expect English listings, catalogue photography, shipping, GST, returns and waiting for payouts. Most village and old-city artisans can't manage this, so online they don't exist.
- **Middlemen take the margin.** Without their own buyers, artisans sell to traders at low prices, while copies sell to tourists in shops.
- **Demand exists but can't find them.** In our own survey of **103 people**, **90%** said they struggle to find authentic local experiences (36% often, 54% sometimes), and **82%** said they would use one platform to discover crafts and makers.
- **Traditions are dying for lack of buyers.** When income stops, the next generation leaves the craft.

This is an **everyday economic problem**: livelihoods and income for 64 lakh people.

## Who it's for
1. **Artisans and craftspeople** (blue pottery, block printing, lac bangles, bandhej, terracotta, miniature painting, folk music and more). They're the primary users, starting with six Rajasthan destinations: Jaipur, Jodhpur, Udaipur, Jaisalmer, Bundi and Shekhawati.
2. **Buyers who want to pay makers directly:** travellers, shops and boutiques, hotels and corporate gifting, and students who want to learn a craft.

## How Sanjeevika turns visibility into income
1. **Get listed in 2 minutes by speaking.** The artisan speaks in Hindi (live dictation or a voice note) and adds photos.
   - Live dictation (or Amazon Transcribe for recorded voice notes) turns the speech into text.
   - Amazon Bedrock writes an honest listing (only facts the artisan gave) and checks the photos show the craft.
   - Amazon Rekognition blocks unsafe photos, and Amazon Comprehend hides personal details typed into the story.
   - It's made bilingual (Amazon Translate, or Amazon Bedrock where Translate isn't available).
2. **Receive buyer requests.** Buyers send a request to buy, a bulk or shop order, a workshop booking or a custom order.
   - The artisan gets a **private page** listing every request, with one-tap call and WhatsApp, and it can be read aloud by Amazon Polly.
   - **Zero commission:** 100% of the price goes to the maker.
3. **Earn from workshops.** Hands-on classes with makers are bookable on the Workshops tab. A day of teaching is a day of income.
4. **Get visitors through AI trip plans.** The multi-city trip planner (Bedrock plus Amazon Location Service routes) puts at least one maker visit in every day.
   - It's weather-aware, plans for groups, and has an option to favour low-traffic towns.
5. **Community support for at-risk crafts.** Fundraisers for tools, materials and apprentices (pledges only in this prototype), plus a guide to government schemes (PM Vishwakarma, the Artisan Pehchan card, GI).
6. **Trust.** GPS-verified reviews ("Verified visit"), community reporting (3 reports hide a listing or review until checked), and AI moderation.

## What makes it different
- **Voice-first for the seller.** Other platforms start with the buyer. Sanjeevika starts by making it effortless for an artisan who can't type English to get found.
- **Buyers come to the maker.** The artisan doesn't need a catalogue, shipping or payouts. Visitors, workshops and direct orders bring income to their door.
- **Demand is routed to makers.** The AI planner's job is to turn footfall into artisan income, not to be a generic travel guide.
- **Fully bilingual.** The whole site switches between English and Hindi with one dropdown.

## Impact (measured live)
The Impact page and an Amazon CloudWatch dashboard track:
- Artisans listed by voice
- Buyer requests, bulk orders and workshop bookings
- Maker visits included in trip plans and visits to low-traffic towns
- Pledges to at-risk crafts
- Verified reviews
- The crafts that still need buyers

## Pilot scope and next steps
The Rajasthan pilot covers 6 destinations, 78 verified places, 23 curated craft traditions (7 GI-tagged) and 12 festivals and crafts fairs.

Next steps:
- Onboard real artisans through craft clusters and NGOs (Sanganer, Bagru, Molela).
- Payments to verified artisan bank accounts.
- Listing by phone call (IVR) for artisans without smartphones.
- More Indian languages and states.
