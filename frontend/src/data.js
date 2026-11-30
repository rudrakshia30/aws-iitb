// Shared constants and helpers for categories, photos and distances.

export const CATS = {
  heritage: { label: 'Heritage', icon: '🏯', color: '#7A1F2B' },
  food: { label: 'Food', icon: '🍛', color: '#C26A12' },
  craft: { label: 'Craft & bazaars', icon: '🏺', color: '#2F7D5B' },
  hidden: { label: 'Hidden gem', icon: '💎', color: '#4B5FA8' },
  culture: { label: 'Culture', icon: '🎭', color: '#8A3FA0' },
  maker: { label: 'Meet the makers', icon: '🧑‍🎨', color: '#E8772E' },
}

export const INTERESTS = ['Heritage', 'Food', 'Crafts', 'Hidden gems', 'Culture']
export const PACES = [
  { id: 'relaxed', label: 'Relaxed (3 stops a day)' },
  { id: 'balanced', label: 'Balanced (4 stops a day)' },
  { id: 'packed', label: 'Packed (5 stops a day)' },
]
export const DAY_COLORS = ['#7A1F2B', '#E8772E', '#2F7D5B', '#4B5FA8', '#8A3FA0', '#C26A12', '#1F6F8B']

/** 'maker' for craft traditions and artisan listings, otherwise the place category. */
export function kindOf(item) {
  if (!item) return 'heritage'
  if (item.type === 'craft' || item.type === 'artisan' || item.kind === 'maker') return 'maker'
  return item.category || item.kind || 'heritage'
}
export const catInfo = (item) => CATS[kindOf(item)] || CATS.heritage
export const itemName = (i) => i?.title || i?.name || i?.craft || ''

export function haversineKm(a, b) {
  const R = 6371
  const rad = (d) => (d * Math.PI) / 180
  const dLat = rad(b[0] - a[0])
  const dLng = rad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export function nearby(item, all, n = 4) {
  return all
    .filter((x) => x.id !== item.id && x.city === item.city)
    .map((x) => ({ ...x, km: haversineKm([item.lat, item.lng], [x.lat, x.lng]) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, n)
}

export const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`)

// ---------------------------------------------------------------- photos
// Photos load live from Wikipedia / Wikimedia Commons (freely licensed). Each item has a search phrase (photo_q).
const WIKI =
  'https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrlimit=3&prop=pageimages&piprop=thumbnail&pithumbsize=640&gsrsearch='
const memo = new Map()

export function wikiPhoto(q) {
  if (!q) return Promise.resolve(null)
  if (!memo.has(q)) {
    memo.set(
      q,
      (async () => {
        try {
          const c = localStorage.getItem('ph3:' + q)
          if (c) return JSON.parse(c)
        } catch {
          /* ignore */
        }
        try {
          const d = await (await fetch(WIKI + encodeURIComponent(q))).json()
          const pages = Object.values(d.query?.pages || {})
            .filter((p) => p.thumbnail)
            .sort((a, b) => a.index - b.index)
          const res = pages.length ? { src: pages[0].thumbnail.source, title: pages[0].title } : null
          try {
            localStorage.setItem('ph3:' + q, JSON.stringify(res))
          } catch {
            /* storage full */
          }
          return res
        } catch {
          return null
        }
      })(),
    )
  }
  return memo.get(q)
}
