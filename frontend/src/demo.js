// Demo mode: runs the real UI with the seed data when no backend is configured (config.json apiUrl is empty).
import seed from '../../backend/src/seed/rajasthan.json'
import { haversineKm, kindOf } from './data.js'

const ART_KEY = 'sj-demo-artisans'
const TRIP_KEY = 'sj-demo-trips'
const read = (k) => {
  try {
    return JSON.parse(localStorage.getItem(k) || '{}')
  } catch {
    return {}
  }
}
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

function catalog() {
  const places = seed.places.map((p) => ({ ...p, type: 'place' }))
  const crafts = seed.crafts.map((c) => ({ ...c, type: 'craft', name: c.craft, curated: true }))
  const artisans = Object.values(read(ART_KEY)).filter((a) => a.type === 'artisan')
  const pledges = read(PLEDGE_KEY)
  const funds = (seed.funds || []).map((f) => ({ ...f, pledged_inr: pledges[f.id]?.total || 0, backers: pledges[f.id]?.backers || 0 }))
  return { cities: seed.cities, places, crafts, artisans, events: seed.events || [], funds }
}
const PLEDGE_KEY = 'sj-demo-pledges'
const REVIEW_KEY = 'sj-demo-reviews'
const ENQ_KEY = 'sj-demo-enquiries'
const allOf = (c) => [...c.places, ...c.crafts, ...c.artisans]

// ---------------------------------------------------------------- rule planner (mirrors backend/src/logic.py)
const PACE = { relaxed: 3, balanced: 4, packed: 5 }
const INTEREST_KINDS = { heritage: ['heritage'], food: ['food'], crafts: ['maker', 'craft'], 'hidden gems': ['hidden'], culture: ['culture'] }
const ORDER = { heritage: 1, hidden: 2, food: 3, maker: 4, craft: 5, culture: 6 }
const LABEL = { heritage: 'Forts & palaces', maker: 'Meet the makers', craft: 'Craft bazaars', food: 'Food trail', hidden: 'Hidden gems', culture: 'Folk culture' }

function allocate(cities, days) {
  const cs = cities.slice(0, days)
  const base = Math.floor(days / cs.length)
  const extra = days % cs.length
  return cs.flatMap((c, i) => Array(base + (i < extra ? 1 : 0)).fill(c))
}

function demoPlan({ cities = ['jaipur'], days = 3, pace = 'balanced', interests = [], notes = '', include = [] }) {
  const cat = catalog()
  const items = allOf(cat)
  const n = PACE[pace] || 4
  const kinds = new Set(interests.flatMap((i) => INTEREST_KINDS[i.toLowerCase()] || []))
  if (!kinds.size) ['heritage', 'food', 'maker', 'hidden', 'culture'].forEach((k) => kinds.add(k))
  const words = (notes.toLowerCase().match(/[a-z]+/g) || []).filter((w) => w.length > 3)
  const score = (i, centre) => {
    const k = kindOf(i)
    const tags = (i.tags || []).join(' ').toLowerCase()
    let s = 1 + (kinds.has(k) ? 3 : 0) + (k === 'maker' ? 0.5 : 0) - ((i.visit_min || 60) >= 200 ? 1.5 : 0)
    if (tags.includes('unesco') || tags.includes('fort')) s += 1
    const hay = `${i.name} ${tags} ${i.craft || ''}`.toLowerCase()
    words.forEach((w) => hay.includes(w) && (s += 2))
    s -= Math.max(0, haversineKm(centre, [i.lat, i.lng]) - 15) * 0.04
    return s
  }
  const late = (i) => /sunset|evening|night|dinner/i.test(i.best_time || '')
  const dayCities = allocate(cities.length ? cities : ['jaipur'], Math.max(1, Math.min(+days || 3, 10)))
  const seen = new Set()
  let prev = null
  const outDays = dayCities.map((city, d) => {
    const cityItems = items.filter((i) => i.city === city)
    const centre = [cityItems.reduce((s, i) => s + i.lat, 0) / cityItems.length, cityItems.reduce((s, i) => s + i.lng, 0) / cityItems.length]
    const base = Object.fromEntries(cityItems.map((i) => [i.id, score(i, centre)]))
    const pool = cityItems.filter((i) => !seen.has(i.id)).sort((a, b) => base[b.id] - base[a.id])
    const pick = pool.filter((i) => include.includes(i.id))
    for (const want of ['maker', 'food']) {
      if (want === 'food' && !kinds.has('food')) continue
      if (!pick.some((i) => kindOf(i) === want)) {
        const f = pool.find((i) => kindOf(i) === want && !pick.includes(i))
        if (f) pick.push(f)
      }
    }
    let mins = pick.reduce((s, i) => s + (i.visit_min || 60), 0)
    while (pick.length < n) {
      const counts = {}
      pick.forEach((i) => (counts[kindOf(i)] = (counts[kindOf(i)] || 0) + 1))
      let best = null
      let bestS = -Infinity
      for (const i of pool) {
        if (pick.includes(i) || mins + (i.visit_min || 60) > 540) continue
        const s = base[i.id] - 2.5 * (counts[kindOf(i)] || 0) // keep the day varied
        if (s > bestS) [best, bestS] = [i, s]
      }
      if (!best) break
      pick.push(best)
      mins += best.visit_min || 60
    }
    pick.sort((a, b) => Number(late(a)) - Number(late(b)) || (ORDER[kindOf(a)] || 3) - (ORDER[kindOf(b)] || 3))
    let t = 9 * 60
    const stops = pick.map((i) => {
      seen.add(i.id)
      if (late(i) && t < 1020) t = 1020
      const time = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
      const slot = t < 720 ? 'Morning' : t < 1020 ? 'Afternoon' : 'Evening'
      t += (i.visit_min || 60) + 30
      const k = kindOf(i)
      return {
        id: i.id, time, slot, duration_min: i.visit_min || 60, name: i.name, kind: k, category: i.category || '',
        type: i.type, city: i.city, area: i.area || '', lat: i.lat, lng: i.lng, craft: i.craft || '', photo_q: i.photo_q || '',
        photo_urls: i.photo_urls || [], gi: !!i.gi,
        why: k === 'maker' ? `Meet the makers of ${i.name} and buy directly, so your money reaches the artisans.` : i.tip || '',
      }
    })
    const cityInfo = seed.cities.find((c) => c.id === city)
    const pts = stops.map((s) => [s.lat, s.lng])
    let km = 0
    for (let k = 1; k < pts.length; k++) km += haversineKm(pts[k - 1], pts[k])
    km *= 1.3
    const ks = [...new Set(stops.map((s) => s.kind))].slice(0, 2).map((k) => LABEL[k])
    const day = {
      day: d + 1, city, city_name: cityInfo.name, theme: `${cityInfo.name} · ${ks.join(' & ')}`, stops,
      route: { source: 'estimate', distance_km: +km.toFixed(1), duration_min: Math.round((km / 20) * 60), line: pts.map((p) => [p[1], p[0]]) },
    }
    if (prev && prev.id !== city) {
      const dk = haversineKm([prev.lat, prev.lng], [cityInfo.lat, cityInfo.lng]) * 1.25
      day.travel = { from: prev.name, to: cityInfo.name, distance_km: Math.round(dk), drive_hours: +(dk / 55).toFixed(1) }
    }
    prev = cityInfo
    return day
  })
  const names = [...new Set(dayCities)].map((c) => seed.cities.find((x) => x.id === c).name)
  return {
    id: `t-demo${Date.now().toString(16)}`, type: 'itinerary', planner: 'rules', cities, pace, interests, notes,
    title: `${dayCities.length} day${dayCities.length > 1 ? 's' : ''} in ${names.join(', ')}`,
    summary: 'Demo mode plan built by our rules engine. Once deployed, Amazon Bedrock writes a personalised plan and Amazon Location Service calculates real road routes.',
    tips: ['Carry cash for small artisan workshops.', 'Start forts early to avoid the midday heat.', 'Ask before photographing people and workshops.'],
    days: outDays,
    totals: {
      distance_km: +outDays.reduce((s, d) => s + d.route.distance_km, 0).toFixed(1),
      drive_min: outDays.reduce((s, d) => s + d.route.duration_min, 0),
      route_source: 'estimate',
      intercity_km: outDays.reduce((s, d) => s + (d.travel?.distance_km || 0), 0),
    },
  }
}

// ---------------------------------------------------------------- router
export async function demoHandle(method, path, body) {
  await wait(250)
  const route = `${method} ${path.split('?')[0]}`
  if (route === 'GET /catalog') return catalog()
  if (route.startsWith('GET /items/')) {
    const id = decodeURIComponent(path.split('/').pop())
    const trips = read(TRIP_KEY)
    const item = allOf(catalog()).find((i) => i.id === id) || trips[id]
    if (!item) throw new Error('Not found')
    return item
  }
  if (route === 'POST /translate') {
    if (body.texts) return { translations: body.texts, engine: 'demo mode (no translation)' }
    return { fields: {}, demo: true }
  }
  if (route === 'POST /speak') return { audio_base64: '' }
  if (route === 'POST /plan') {
    await wait(700)
    const trip = demoPlan(body)
    const trips = read(TRIP_KEY)
    trips[trip.id] = trip
    write(TRIP_KEY, trips)
    return trip
  }
  if (route === 'POST /uploads') return { uploads: body.files.map((_, i) => ({ key: `demo-${i}`, url: '', fields: {} })) }
  if (route === 'POST /transcribe') return { job: 'demo' }
  if (route.startsWith('GET /transcribe/')) return { status: 'COMPLETED', text: '(Demo mode: your voice note would be transcribed by Amazon Transcribe here.)' }
  if (route === 'POST /artisans/draft') {
    await wait(900)
    const city = seed.cities.find((c) => c.id === body.city) || seed.cities[0]
    const said = [body.transcript, body.notes].filter(Boolean).join(' ')
    const draft = {
      id: `d-demo${Date.now().toString(16)}`, type: 'draft', city: city.id, name: body.name || 'A local artisan',
      area: body.area || '', lat: city.lat + (Math.random() - 0.5) * 0.02, lng: city.lng + (Math.random() - 0.5) * 0.02,
      craft: body.craft, title: `${body.craft}${body.name ? ` by ${body.name}` : ''}`,
      tagline: `${body.craft} from ${body.area ? body.area + ', ' : ''}${city.name}`, story_en: said,
      process: [], what_you_can_do: ['Visit the workshop', 'Buy directly from the maker'], ai_written: false,
      photo_check: { matches_craft: false, confidence: 'low', notes: 'Demo mode: Amazon Bedrock checks photos once deployed.' },
      verified: false, photo_urls: body.photoPreviews || [], contact_public: body.showContact ? body.contact || '' : '',
      i18n_hi: {},
    }
    const all = read(ART_KEY)
    all[draft.id] = draft
    write(ART_KEY, all)
    return draft
  }
  if (route === 'POST /artisans') {
    const all = read(ART_KEY)
    const d = all[body.draftId]
    if (!d) throw new Error('Draft not found')
    const token = Math.random().toString(36).slice(2, 14)
    const item = { ...d, id: 'a-' + d.id.slice(2), type: 'artisan', status: 'published', published_at: new Date().toISOString(), owner_token: token }
    delete all[d.id]
    all[item.id] = item
    write(ART_KEY, all)
    return item
  }
  if (route === 'POST /enquiries') {
    const item = allOf(catalog()).find((i) => i.id === body.targetId)
    if (!item) throw new Error('Artisan or craft not found')
    if (!body.message || body.message.trim().length < 3) throw new Error('Tell the artisan what you would like')
    if (!body.contact || (body.contact.replace(/\D/g, '').length < 10 && !body.contact.includes('@'))) throw new Error('Add a phone number or email so the artisan can reply')
    const all = read(ENQ_KEY)
    const e = { id: Math.random().toString(16).slice(2, 14), type: body.type || 'buy', message: body.message, quantity: body.quantity || 1, name: body.name || 'Buyer', contact: body.contact, budget: body.budget || '', created_at: new Date().toISOString(), city: item.city, item: item.title || item.name }
    all[body.targetId] = [...(all[body.targetId] || []), e]
    write(ENQ_KEY, all)
    return { ok: true, id: e.id, direct_contact: item.contact_public || '', relay: item.type === 'craft' }
  }
  if (route.startsWith('GET /enquiries/')) {
    const id = decodeURIComponent(path.split('/').pop().split('?')[0])
    const k = new URLSearchParams(path.split('?')[1] || '').get('k')
    const listing = read(ART_KEY)[id]
    if (!listing || listing.owner_token !== k) throw new Error('This private link is not valid')
    const { owner_token: _ignored, ...pub } = listing // eslint-disable-line no-unused-vars
    return { listing: pub, enquiries: (read(ENQ_KEY)[id] || []).slice().reverse(), reviews: (read(REVIEW_KEY)[id] || []).length }
  }
  if (route.startsWith('GET /reviews/')) {
    const id = decodeURIComponent(path.split('/').pop())
    const list = (read(REVIEW_KEY)[id] || []).filter((r) => (r.flags || 0) < 3)
    return {
      item_id: id, count: list.length, reviews: list.slice().reverse(),
      average: list.length ? +(list.reduce((s, r) => s + r.rating, 0) / list.length).toFixed(1) : null,
      geo_verified: list.filter((r) => r.geo_verified).length,
    }
  }
  if (route === 'POST /reviews') {
    const item = allOf(catalog()).find((i) => i.id === body.itemId)
    if (!item) throw new Error('Place not found')
    if (!(body.rating >= 1 && body.rating <= 5)) throw new Error('Rating must be 1 to 5 stars')
    if (!body.text || body.text.trim().length < 3) throw new Error('Please write a few words')
    const geo = body.lat != null && haversineKm([body.lat, body.lng], [item.lat, item.lng]) <= 1.5 && (body.accuracy || 0) <= 500
    const text = body.text.replace(/\+?\d[\d\s-]{8,}\d/g, '[phone hidden]')
    const r = { id: Math.random().toString(16).slice(2, 14), rating: body.rating, text, name: body.name || 'Traveller', geo_verified: geo, sentiment: '', flags: 0, created_at: new Date().toISOString() }
    const all = read(REVIEW_KEY)
    all[body.itemId] = [...(all[body.itemId] || []), r]
    write(REVIEW_KEY, all)
    return r
  }
  if (route === 'POST /flag') return { ok: true }
  if (route === 'POST /identify') {
    return { source: 'demo', description: 'Demo mode: Amazon Rekognition and Bedrock identify the photo once deployed.', labels: [], matches: [{ id: 'c-jai-blue-pottery', confidence: 'low', why: 'Example match in demo mode' }, { id: 'jai-hawa-mahal', confidence: 'low', why: 'Example match in demo mode' }] }
  }
  if (route === 'POST /pledge') {
    const all = read(PLEDGE_KEY)
    const p = all[body.fundId] || { total: 0, backers: 0 }
    all[body.fundId] = { total: p.total + Number(body.amount), backers: p.backers + 1 }
    write(PLEDGE_KEY, all)
    return { fundId: body.fundId, pledged_inr: all[body.fundId].total, backers: all[body.fundId].backers }
  }
  if (route === 'GET /insights') {
    const trips = Object.values(read(TRIP_KEY))
    const stops = trips.flatMap((t) => t.days.flatMap((d) => d.stops))
    const makers = stops.filter((s) => s.kind === 'maker')
    const byCity = {}
    const byCraft = {}
    makers.forEach((s) => {
      const c = seed.cities.find((x) => x.id === s.city)?.name || s.city
      byCity[c] = (byCity[c] || 0) + 1
      byCraft[s.name] = (byCraft[s.name] || 0) + 1
    })
    const cat = catalog()
    const reviews = Object.values(read(REVIEW_KEY)).flat()
    const enqs = Object.values(read(ENQ_KEY)).flat()
    const enqByCity = {}
    const enqByItem = {}
    enqs.forEach((e) => {
      const c = seed.cities.find((x) => x.id === e.city)?.name || e.city
      enqByCity[c] = (enqByCity[c] || 0) + 1
      enqByItem[e.item] = (enqByItem[e.item] || 0) + 1
    })
    return {
      artisans_listed: cat.artisans.length, crafts_covered: cat.crafts.length, cities: seed.cities.length, places: cat.places.length,
      buyer_enquiries: enqs.length, bulk_enquiries: enqs.filter((e) => e.type === 'bulk').length, workshop_requests: enqs.filter((e) => e.type === 'workshop').length,
      enquiries_by_city: enqByCity, top_enquired: Object.entries(enqByItem).sort((a, b) => b[1] - a[1]).slice(0, 8),
      generated_at: new Date().toISOString(), trips_planned: trips.length, ai_planned_share: 0, stops_planned: stops.length,
      maker_visits_planned: makers.length, low_traffic_stops: stops.filter((s) => s.category === 'hidden' || ['bundi', 'shekhawati'].includes(s.city)).length,
      visits_by_city: byCity, top_crafts: Object.entries(byCraft).sort((a, b) => b[1] - a[1]).slice(0, 8),
      listings_published: cat.artisans.length, listings_by_city: Object.fromEntries(seed.cities.map((c) => [c.name, cat.artisans.filter((a) => a.city === c.id).length])),
      photo_checked_listings: 0, reviews: reviews.length, geo_verified_reviews: reviews.filter((r) => r.geo_verified).length, sentiment: {},
      pledged_inr: cat.funds.reduce((s, f) => s + f.pledged_inr, 0), backers: cat.funds.reduce((s, f) => s + f.backers, 0),
      least_supported_crafts: cat.crafts.map((c) => ({ id: c.id, name: c.name, city: seed.cities.find((x) => x.id === c.city).name, planned_visits: byCraft[c.name] || 0, community_listings: 0, fundraiser: (seed.funds || []).some((f) => f.craft_id === c.id) })).sort((a, b) => a.planned_visits - b.planned_visits).slice(0, 6),
    }
  }
  throw new Error(`Demo mode: ${route} not available`)
}
