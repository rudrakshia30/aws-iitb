import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import MapView from './MapView.jsx'
import Photo from './Photo.jsx'
import ListenButton from './ListenButton.jsx'
import { api } from '../api.js'
import { CATS, DAY_COLORS, fmtMin } from '../data.js'
import { useLang } from '../i18n.jsx'

const SLOT_ICON = { Morning: '🌅', Afternoon: '☀️', Evening: '🌙' }

/** Renders a trip: summary, map with day routes, day-by-day stops, Hindi toggle, listen, share, print. */
export default function Itinerary({ trip }) {
  const { t, lang } = useLang()
  const [activeDay, setActiveDay] = useState(0) // 0 = all days
  const [hi, setHi] = useState(null)
  const [showHi, setShowHi] = useState(false)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const view = showHi && hi ? hi : trip

  const days = activeDay ? view.days.filter((d) => d.day === activeDay) : view.days
  const points = useMemo(
    () =>
      days.flatMap((d) =>
        d.stops.map((s, i) => ({
          id: s.id, lat: s.lat, lng: s.lng, kind: s.kind, label: s.name,
          number: activeDay ? i + 1 : undefined, color: activeDay ? undefined : DAY_COLORS[(d.day - 1) % DAY_COLORS.length],
        })),
      ),
    [days, activeDay],
  )
  const routes = useMemo(
    () => days.map((d) => ({ id: d.day, line: d.route?.line || [], color: DAY_COLORS[(d.day - 1) % DAY_COLORS.length] })),
    [days],
  )

  // follow the site language: Hindi site -> translate the itinerary with Amazon Translate
  useEffect(() => {
    if (lang === 'hi' && !showHi) toggleHindi()
    if (lang === 'en' && showHi) setShowHi(false)
  }, [lang, trip.id]) // eslint-disable-line react-hooks/exhaustive-deps

  async function toggleHindi() {
    if (showHi) return setShowHi(false)
    if (hi) return setShowHi(true)
    setBusy('hi')
    setMsg('')
    try {
      const texts = [trip.title, trip.summary || '', ...trip.days.flatMap((d) => [d.theme || '', ...d.stops.map((s) => s.why || '')]), ...(trip.tips || [])]
      const r = await api.translateTexts(texts)
      let k = 0
      const t = () => r.translations[k++]
      const out = { ...trip, title: t(), summary: t() }
      out.days = trip.days.map((d) => {
        const theme = t()
        return { ...d, theme, stops: d.stops.map((s) => ({ ...s, why: t() })) }
      })
      out.tips = (trip.tips || []).map(() => t())
      setHi(out)
      setShowHi(true)
      if (r.engine && r.engine.startsWith('demo')) setMsg(t('Demo mode: Amazon Translate will translate this once deployed.'))
    } catch (e) {
      setMsg(t('Translation failed:') + ' ' + e.message)
    } finally {
      setBusy('')
    }
  }

  function share() {
    const url = `${window.location.origin}/trip/${trip.id}`
    if (navigator.share) navigator.share({ title: trip.title, url }).catch(() => {})
    else navigator.clipboard?.writeText(url).then(() => setMsg(t('Link copied:') + ' ' + url))
  }

  const speech = [view.title, view.summary, ...view.days.map((d) => `Day ${d.day}. ${d.theme}. ` + d.stops.map((s) => `${s.slot}: ${s.name}.`).join(' '))].join(' ')
  const ai = trip.planner === 'bedrock'
  const makers = trip.days.reduce((n, d) => n + d.stops.filter((s) => s.kind === 'maker').length, 0)
  const quietCount = trip.days.reduce((n, d) => n + d.stops.filter((s) => s.low_traffic).length, 0)

  return (
    <div className="panel itinerary">
      <h2>{view.title}</h2>
      <span className={'badge' + (ai ? ' gi' : '')}>
        {ai ? t('✨ AI-generated (Amazon Bedrock) from verified Sanjeevika data') : t('🧭 Smart-rules itinerary from verified Sanjeevika data')}
      </span>
      {view.summary && <p className="summary">{view.summary}</p>}

      <div className="stats-row">
        <div><b>{trip.days.length}</b> {t('days')}</div>
        <div><b>{trip.days.reduce((n, d) => n + d.stops.length, 0)}</b> {t('stops')}</div>
        <div><b>{makers}</b> {t('maker visits')}</div>
        <div><b>{Math.round(trip.totals?.distance_km || 0)}</b> {t('km in cities')}</div>
        {quietCount > 0 && <div><b>{quietCount}</b> {t('low-traffic stops')}</div>}
        {trip.totals?.intercity_km > 0 && <div><b>{trip.totals.intercity_km}</b> {t('km between cities')}</div>}
      </div>

      <div className="actions no-print">
        <button className="btn alt sm" onClick={toggleHindi} disabled={busy === 'hi'}>
          {busy === 'hi' ? t('Translating…') : showHi ? 'Show in English' : 'हिन्दी में देखें'}
        </button>
        <ListenButton text={speech} lang={showHi ? 'hi' : 'en'} />
        <button className="btn alt sm" onClick={share}>🔗 {t('Share')}</button>
        <button className="btn alt sm" onClick={() => window.print()}>🖨 {t('Print / PDF')}</button>
      </div>
      {msg && <div className="msg info">{msg}</div>}

      <div className="day-chips no-print">
        <button className={'chip' + (activeDay === 0 ? ' on' : '')} onClick={() => setActiveDay(0)}>{t('All days')}</button>
        {trip.days.map((d) => (
          <button key={d.day} className={'chip' + (activeDay === d.day ? ' on' : '')} onClick={() => setActiveDay(d.day)}>
            <i className="dot" style={{ background: DAY_COLORS[(d.day - 1) % DAY_COLORS.length] }} /> {t('Day')} {d.day}
          </button>
        ))}
      </div>
      <MapView points={points} routes={routes} height={340} />
      <p className="meta">
        {t('Routes:')} {trip.totals?.route_source === 'amazon-location' ? t('Amazon Location Service (real roads)') : t('estimated (straight-line × 1.3)')}
      </p>

      {days.map((d) => (
        <div className="day" key={d.day} style={{ borderColor: DAY_COLORS[(d.day - 1) % DAY_COLORS.length] }}>
          {d.travel && (
            <div className="travel">
              🚗 {t('Travel')} {d.travel.from} → {d.travel.to}: {t('about')} {d.travel.distance_km} km, {d.travel.drive_hours} {t('h by road. Start early.')}
            </div>
          )}
          <h3>
            {t('Day')} {d.day} · {d.theme || d.city_name}
          </h3>
          <div className="meta">
            📍 {d.city_name}
            {d.route?.distance_km ? ` · ${d.route.distance_km} km, ${t('about')} ${fmtMin(d.route.duration_min)} ${t('driving between stops')}` : ''}
          </div>
          {d.stops.map((s) => (
            <Link to={`/p/${s.id}`} className="stop" key={s.id}>
              <Photo item={s} small />
              <div className="stopbody">
                <div className="slot">
                  {SLOT_ICON[s.slot] || '🕒'} {t(s.slot)} {s.time && `· ${s.time}`} · {fmtMin(s.duration_min)}
                </div>
                <b>
                  {(CATS[s.kind] || CATS.heritage).icon} {s.name}
                </b>
                <span className="meta"> · {s.area || d.city_name}</span>
                {s.kind === 'maker' && <span className="badge maker">{t('Meet the maker')}</span>}
                {s.low_traffic && <span className="badge quiet">🌿 {t('Low-traffic gem')}</span>}
                {s.gi && <span className="badge gi">GI</span>}
                <div>{s.why}</div>
              </div>
            </Link>
          ))}
        </div>
      ))}

      {view.tips?.length > 0 && (
        <div className="tip">
          {view.tips.map((t, i) => (
            <div key={i}>💡 {t}</div>
          ))}
        </div>
      )}
    </div>
  )
}
