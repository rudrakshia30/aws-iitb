import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCatalog } from '../hooks.js'
import { useLang } from '../i18n.jsx'
import Photo from '../components/Photo.jsx'
import ItemCard from '../components/ItemCard.jsx'

const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MONTHS_HI = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर']
const HANDS_ON = /try|workshop|lesson|class|make|print your own|learn/i

/** ACTIVITY journey: festival & event tracker by month, plus hands-on craft workshops. */
export default function Activity() {
  const { t, tx, lang } = useLang()
  const { cat, error } = useCatalog()
  const now = new Date().getMonth() + 1
  const [month, setMonth] = useState(now)
  const [city, setCity] = useState('all')
  const months = lang === 'hi' ? MONTHS_HI : MONTHS_EN
  const cityName = useMemo(() => Object.fromEntries((cat?.cities || []).map((c) => [c.id, tx(c, 'name')])), [cat, tx])

  if (error) return <div className="msg err">{error}</div>
  if (!cat) return <div className="spin">{t('Loading…')}</div>

  const inCity = (x) => city === 'all' || x.city === city
  const events = cat.events.filter((e) => inCity(e) && (month === 0 || e.months.includes(month)))
  const upcoming = cat.events
    .filter(inCity)
    .map((e) => ({ e, next: Math.min(...e.months.map((m) => (m - now + 12) % 12)) }))
    .sort((a, b) => a.next - b.next)
    .slice(0, 4)
  const workshops = cat.crafts.filter((c) => inCity(c) && (c.what_you_can_do || []).some((w) => HANDS_ON.test(w)))

  return (
    <>
      <div className="artisan-band">
        <div>
          <b>🧑‍🏫 {t('Learn a craft from the people who keep it alive')}</b>
          <span>{t('A workshop pays an artisan for a day of teaching and brings new buyers to their work. Book directly, no middleman.')}</span>
        </div>
      </div>
      <div className="bar">
        <select value={city} onChange={(e) => setCity(e.target.value)} aria-label={t('City')}>
          <option value="all">{t('All cities')}</option>
          {cat.cities.map((c) => (
            <option key={c.id} value={c.id}>{tx(c, 'name')}</option>
          ))}
        </select>
      </div>

      <h2 className="section">🧑‍🏫 {t('Hands-on workshops with makers')} ({workshops.length})</h2>
      <div className="grid">
        {workshops.map((c) => (
          <ItemCard key={c.id} item={c} cityName={cityName[c.city]} href={`/p/${c.id}?enquire=workshop`} cta={'📅 ' + t('Book a workshop')}
            extra={(tx(c, 'what_you_can_do') || []).find((w) => HANDS_ON.test(w))} />
        ))}
      </div>

      <div className="panel" style={{ marginTop: 22 }}>
        <h2>🎪 {t('Fairs & festivals where artisans sell')}</h2>
        <div className="month-strip">
          <button className={'chip sm' + (month === 0 ? ' on' : '')} onClick={() => setMonth(0)}>{t('All year')}</button>
          {months.map((m, i) => (
            <button key={m} className={'chip sm' + (month === i + 1 ? ' on' : '') + (i + 1 === now ? ' now' : '')} onClick={() => setMonth(i + 1)}>
              {m.slice(0, lang === 'hi' ? 6 : 3)}
            </button>
          ))}
        </div>
        {upcoming.length > 0 && month === now && (
          <p className="meta">
            ⏭ {t('Coming up next:')} {upcoming.map(({ e }) => tx(e, 'name')).join(' · ')}
          </p>
        )}
        <div className="grid">
          {events.map((e) => (
            <div className="card" key={e.id}>
              <Photo item={{ ...e, category: 'culture' }} />
              <div className="badges">
                <span className="badge">{e.kind === 'fair' ? '🛍️ ' + t('Crafts fair') : e.kind === 'music' ? '🎶 ' + t('Music') : '🎉 ' + t('Festival')}</span>
                {e.months.includes(now) && <span className="badge gi">{t('This month')}</span>}
              </div>
              <h3>{tx(e, 'name')}</h3>
              <div className="meta">📍 {cityName[e.city]} · {tx(e, 'where')}</div>
              <div className="facts"><span>🗓 {tx(e, 'when')}</span></div>
              <p>{tx(e, 'desc')}</p>
              <Link className="btn alt sm" to={`/plan?city=${e.city}`}>✨ {t('Plan a trip around this')}</Link>
            </div>
          ))}
          {!events.length && <p className="meta">{t('No festivals listed for this month here. Try another month or city.')}</p>}
        </div>
        <p className="meta">{t('Festival dates follow the lunar calendar and change every year. Check with Rajasthan Tourism before you travel.')}</p>
      </div>
    </>
  )
}
