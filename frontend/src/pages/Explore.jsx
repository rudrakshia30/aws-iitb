import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useCatalog } from '../hooks.js'
import { useLang } from '../i18n.jsx'
import { CATS, kindOf } from '../data.js'
import ItemCard from '../components/ItemCard.jsx'
import MapView from '../components/MapView.jsx'

const FILTERS = ['all', 'maker', 'craft', 'heritage', 'food', 'hidden', 'culture']

export default function Explore() {
  const { t, tx } = useLang()
  const [params, setParams] = useSearchParams()
  const nav = useNavigate()
  const { cat, error } = useCatalog()
  const [q, setQ] = useState('')
  const [hover, setHover] = useState(null)
  const [view, setView] = useState('grid')
  const city = params.get('city') || 'all'
  const filter = params.get('cat') || 'all'

  const setParam = (k, v) => {
    const p = new URLSearchParams(params)
    if (!v || v === 'all') p.delete(k)
    else p.set(k, v)
    setParams(p, { replace: true })
  }

  const cityName = useMemo(() => Object.fromEntries((cat?.cities || []).map((c) => [c.id, tx(c, 'name')])), [cat, tx])
  const list = useMemo(() => {
    if (!cat) return []
    const words = q.toLowerCase().trim()
    // artisans first: community makers, then craft traditions, then the places around them
    return [...cat.artisans, ...cat.crafts, ...cat.places].filter(
      (i) =>
        (city === 'all' || i.city === city) &&
        (filter === 'all' || kindOf(i) === filter) &&
        (!words ||
          `${i.name} ${i.title || ''} ${i.area || ''} ${i.desc || ''} ${(i.tags || []).join(' ')} ${i.hi?.name || ''} ${i.hi?.desc || ''}`
            .toLowerCase()
            .includes(words)),
    )
  }, [cat, city, filter, q])

  const points = useMemo(() => list.map((i) => ({ id: i.id, lat: i.lat, lng: i.lng, kind: kindOf(i), label: i.title || i.name })), [list])
  const cityInfo = cat?.cities.find((c) => c.id === city)

  if (error) return <div className="msg err">{t('Could not reach the Sanjeevika API:')} {error}</div>
  if (!cat) return <div className="spin">{t('Loading…')}</div>

  return (
    <>
      <div className="artisan-band">
        <div>
          <b>🧑‍🎨 {t('Discover the makers behind every craft')}</b>
          <span>{t('Each maker you visit or buy from earns directly. Start with the artisans, then explore the heritage around them.')}</span>
        </div>
        <Link className="btn sm" to="/artisans">🎤 {t('Artisan? Get listed by speaking')}</Link>
      </div>
      <div className="bar">
        <select value={city} onChange={(e) => setParam('city', e.target.value)} aria-label={t('City')}>
          <option value="all">{t('All cities')}</option>
          {cat.cities.map((c) => <option key={c.id} value={c.id}>{tx(c, 'name')}</option>)}
        </select>
        <input type="search" className="search" placeholder={t('Search forts, food, crafts…')} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="seg">
          <button className={view === 'grid' ? 'on' : ''} onClick={() => setView('grid')}>▦ {t('Grid')}</button>
          <button className={view === 'map' ? 'on' : ''} onClick={() => setView('map')}>🗺 {t('Map')}</button>
        </div>
        <Link to="/discover" className="btn alt sm">📷 {t('Snap & Discover')}</Link>
      </div>
      <div className="bar">
        {FILTERS.map((f) => (
          <button key={f} className={'chip' + (filter === f ? ' on' : '')} onClick={() => setParam('cat', f)}>
            {f === 'all' ? t('All') : `${CATS[f].icon} ${t(CATS[f].label)}`}
          </button>
        ))}
      </div>

      {cityInfo && (
        <div className="panel city-intro">
          <h2>{tx(cityInfo, 'name')}: {tx(cityInfo, 'tagline')}</h2>
          <p>{tx(cityInfo, 'intro')}</p>
          <div className="facts">
            <span>🗓 {t('Best season:')} {tx(cityInfo, 'best_season')}</span>
            <span>🚆 {cityInfo.getting_there}</span>
          </div>
          <div className="badges">{cityInfo.known_for.map((k) => <span className="badge" key={k}>{k}</span>)}</div>
          <Link className="btn sm" to={`/plan?city=${cityInfo.id}`}>✨ {t('Plan a trip to')} {tx(cityInfo, 'name')}</Link>
        </div>
      )}

      <p className="meta">{list.length} {t('places and makers')}</p>
      {view === 'map' ? (
        <MapView points={points} onSelect={(id) => nav(`/p/${id}`)} selectedId={hover} height={560} />
      ) : (
        <div className="grid">
          {list.map((i) => <ItemCard key={i.id} item={i} cityName={cityName[i.city]} onHover={setHover} />)}
          {!list.length && <p className="meta">{t('Nothing matches. Try another filter.')}</p>}
        </div>
      )}
    </>
  )
}
