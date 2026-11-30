import { demoHandle } from './demo.js'

let configPromise

export function getConfig() {
  if (!configPromise) {
    configPromise = fetch('/config.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}))
      .then((c) => ({
        apiUrl: (c.apiUrl || '').replace(/\/$/, ''),
        mapKey: c.mapKey || '',
        region: c.region || 'us-east-1',
      }))
  }
  return configPromise
}

export async function isDemo() {
  return !(await getConfig()).apiUrl
}

async function call(method, path, body) {
  const { apiUrl } = await getConfig()
  if (!apiUrl) return demoHandle(method, path, body)
  const res = await fetch(apiUrl + path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  let data = {}
  try {
    data = await res.json()
  } catch {
    /* empty body */
  }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return data
}

export const api = {
  catalog: (lang) => call('GET', `/catalog?city=all${lang === 'hi' ? '&lang=hi' : ''}`),
  item: (id) => call('GET', `/items/${encodeURIComponent(id)}`),
  translateItem: (id) => call('POST', '/translate', { id, target: 'hi' }),
  translateTexts: (texts, target = 'hi', source = 'en') => call('POST', '/translate', { texts, target, source }),
  speak: (text, lang) => call('POST', '/speak', { text, lang }),
  plan: (body) => call('POST', '/plan', body),
  uploads: (files) => call('POST', '/uploads', { files }),
  startTranscribe: (audioKey) => call('POST', '/transcribe', { audioKey }),
  getTranscribe: (job) => call('GET', `/transcribe/${job}`),
  draft: (body) => call('POST', '/artisans/draft', body),
  publish: (draftId) => call('POST', '/artisans', { draftId }),
  reviews: (id) => call('GET', `/reviews/${encodeURIComponent(id)}`),
  addReview: (body) => call('POST', '/reviews', body),
  flag: (body) => call('POST', '/flag', body),
  identify: (photoKey) => call('POST', '/identify', { photoKey }),
  pledge: (fundId, amount) => call('POST', '/pledge', { fundId, amount }),
  insights: () => call('GET', '/insights'),
  enquire: (body) => call('POST', '/enquiries', body),
  myRequests: (id, k) => call('GET', `/enquiries/${encodeURIComponent(id)}?k=${encodeURIComponent(k)}`),
}

/** Upload a blob with the presigned S3 POST returned by /uploads. */
export async function uploadFile(upload, blob) {
  if (!upload.url) return // demo mode
  const form = new FormData()
  Object.entries(upload.fields).forEach(([k, v]) => form.append(k, v))
  form.append('file', blob)
  const res = await fetch(upload.url, { method: 'POST', body: form })
  if (!res.ok) throw new Error('Photo or audio upload failed. Please try again.')
}

// ------------------------------------------------------------ catalog cache (per language)
const catalogPromises = {}

function attachHindi(cat) {
  const map = cat.hi || {}
  const add = (x) => (map[x.id] ? { ...x, hi: map[x.id] } : x)
  return {
    ...cat,
    cities: cat.cities.map(add),
    places: cat.places.map(add),
    crafts: cat.crafts.map((c) => (map[c.id] ? { ...c, hi: { ...map[c.id], name: map[c.id].craft } } : c)),
    events: (cat.events || []).map(add),
    funds: (cat.funds || []).map(add),
  }
}

export function loadCatalog(force = false, lang = localStorage.getItem('sj-lang') || 'en') {
  const key = lang === 'hi' ? 'hi' : 'en'
  if (!catalogPromises[key] || force) {
    catalogPromises[key] = api
      .catalog(key)
      .then((c) => (key === 'hi' ? attachHindi(c) : c))
      .catch((e) => {
        catalogPromises[key] = null
        throw e
      })
  }
  return catalogPromises[key]
}

export function allItems(cat) {
  return [...cat.places, ...cat.crafts, ...cat.artisans]
}
