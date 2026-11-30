import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCatalog } from '../hooks.js'
import { useLang } from '../i18n.jsx'
import ItemCard from '../components/ItemCard.jsx'

/** BUY journey: authentic, GI-tagged craft traditions and verified artisan storefronts (community listings). */
export default function Crafts() {
  const { t, tx } = useLang()
  const { cat, error } = useCatalog(true)
  const [city, setCity] = useState('all')
  const [giOnly, setGiOnly] = useState(false)
  const cityName = useMemo(() => Object.fromEntries((cat?.cities || []).map((c) => [c.id, tx(c, 'name')])), [cat, tx])
  if (error) return <div className="msg err">{t('Could not reach the Sanjeevika API:')} {error}</div>
  if (!cat) return <div className="spin">{t('Loading…')}</div>

  const inCity = (i) => city === 'all' || i.city === city
  const crafts = cat.crafts.filter((c) => inCity(c) && (!giOnly || c.gi))
  const community = cat.artisans.filter(inCity)

  return (
    <>
      <div className="artisan-band">
        <div>
          <b>🛍️ {t('Buy straight from the maker. 100% of the price reaches the artisan.')}</b>
          <span>{t('Send a request to buy, order in bulk for your shop or hotel, or commission a custom piece. No middleman, no commission.')}</span>
        </div>
      </div>
      <div className="bar">
        <select value={city} onChange={(e) => setCity(e.target.value)} aria-label={t('City')}>
          <option value="all">{t('All cities')}</option>
          {cat.cities.map((c) => <option key={c.id} value={c.id}>{tx(c, 'name')}</option>)}
        </select>
        <label className="toggle"><input type="checkbox" checked={giOnly} onChange={(e) => setGiOnly(e.target.checked)} /> {t('GI-tagged only')}</label>
        <Link to="/artisans" className="btn sm">🎤 {t('Are you an artisan? List your craft')}</Link>
      </div>

      <h2 className="section">{t('Artisan storefronts (community listings)')} ({community.length})</h2>
      {community.length ? (
        <div className="grid">{community.map((a) => <ItemCard key={a.id} item={a} cityName={cityName[a.city]} href={`/p/${a.id}?enquire=buy`} cta={'🤝 ' + t('Ask price / Buy')} />)}</div>
      ) : (
        <div className="panel">{t('No listings here yet.')} <Link to="/artisans">{t('Be the first to list your craft by speaking')}</Link>.</div>
      )}

      <h2 className="section">{t('Curated craft traditions')} ({crafts.length})</h2>
      <div className="grid">{crafts.map((c) => <ItemCard key={c.id} item={c} cityName={cityName[c.city]} href={`/p/${c.id}?enquire=bulk`} cta={'📦 ' + t('Order from these makers')} />)}</div>
    </>
  )
}
