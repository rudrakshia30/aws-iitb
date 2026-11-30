import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, allItems } from '../api.js'
import { useCatalog } from '../hooks.js'
import { useLang } from '../i18n.jsx'
import { INTERESTS, PACES } from '../data.js'
import { forecast, weatherText } from '../weather.js'
import Itinerary from '../components/Itinerary.jsx'

const STEPS = ['Reading verified places and makers', 'Planning days with Amazon Bedrock', 'Routing with Amazon Location Service', 'Saving your shareable trip']
const EXAMPLES = ['7 days, love pottery and street food', 'Quiet places, stepwells and painted havelis', 'Folk music and desert sunsets', 'Textiles: block printing and tie-dye']
const GROUPS = ['Solo', 'Couple', 'Family with kids', 'Family with elders', 'Friends', 'Students / school trip']

export default function Planner() {
  const { t, tx } = useLang()
  const [params] = useSearchParams()
  const { cat, error: catError } = useCatalog()
  const [cities, setCities] = useState(['jaipur'])
  const [days, setDays] = useState(3)
  const [pace, setPace] = useState('balanced')
  const [interests, setInterests] = useState(['Heritage', 'Food', 'Crafts', 'Hidden gems'])
  const [notes, setNotes] = useState('')
  const [include, setInclude] = useState([])
  const [groupType, setGroupType] = useState('Couple')
  const [groupSize, setGroupSize] = useState(2)
  const [quiet, setQuiet] = useState(false)
  const [weather, setWeather] = useState({})
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState(0)
  const [error, setError] = useState('')
  const [trip, setTrip] = useState(null)
  const out = useRef(null)

  useEffect(() => {
    if (!cat) return
    const inc = params.get('include')
    const item = inc && allItems(cat).find((i) => i.id === inc)
    if (item) {
      setInclude([item.id])
      setCities([item.city])
    }
    const city = params.get('city')
    if (city && cat.cities.some((x) => x.id === city)) setCities([city])
  }, [params, cat])

  // weather-aware suggestions: fetch the forecast for each chosen city
  useEffect(() => {
    if (!cat) return
    cities.forEach((id) => {
      const c = cat.cities.find((x) => x.id === id)
      if (c && !(id in weather)) forecast(c).then((w) => setWeather((s) => ({ ...s, [id]: w })))
    })
  }, [cities, cat]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (list, setList, v) => setList(list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

  async function go(e) {
    e.preventDefault()
    if (!cities.length) return setError(t('Pick at least one city.'))
    setError('')
    setBusy(true)
    setTrip(null)
    setStep(0)
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 3500)
    try {
      const w = cities.map((c) => weatherText(weather[c])).filter(Boolean).join('; ')
      const tr = await api.plan({
        cities, days: Number(days) || 3, pace, interests, notes, include, quiet, weather: w,
        group: { size: Number(groupSize) || 1, type: groupType },
      })
      setTrip(tr)
      setTimeout(() => out.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
    } catch (err) {
      setError(err.message)
    } finally {
      clearInterval(timer)
      setBusy(false)
    }
  }

  const included = cat && include.map((id) => allItems(cat).find((i) => i.id === id)).filter(Boolean)
  const hot = cities.some((c) => weather[c]?.max >= 35)
  const rainy = cities.some((c) => weather[c]?.rain >= 50)

  return (
    <>
      <form className="panel planner" onSubmit={go}>
        <h2>{t('Plan your heritage journey')}</h2>
        <p className="meta">{t('Itineraries are built only from our curated places and craft clusters, so every stop is real, and every day includes a visit to local makers.')}</p>
        {catError && <div className="msg err">{t('Could not reach the Sanjeevika API:')} {catError}</div>}

        <label>{t('Where? (pick one or more, in the order you want to travel)')}</label>
        <div className="checks">
          {(cat?.cities || []).map((c) => (
            <label key={c.id} className={cities.includes(c.id) ? 'on' : ''}>
              <input type="checkbox" checked={cities.includes(c.id)} onChange={() => toggle(cities, setCities, c.id)} />
              {tx(c, 'name')}
              {cities.includes(c.id) && cities.length > 1 && <small className="order">{cities.indexOf(c.id) + 1}</small>}
            </label>
          ))}
        </div>
        {cities.some((c) => weather[c]) && (
          <div className="weather">
            {cities.map((c) => weather[c] && (
              <span key={c} className="wchip">
                {weather[c].rain >= 50 ? '🌧' : weather[c].max >= 35 ? '🔥' : '⛅'} {tx(cat.cities.find((x) => x.id === c), 'name')} {weather[c].min}–{weather[c].max}°C
              </span>
            ))}
            <span className="meta">
              {hot ? t('Hot week: outdoor sights will be planned for mornings and evenings.') : rainy ? t('Rain likely: indoor museums and workshops get priority.') : t('7-day forecast (Open-Meteo). The planner adapts to the weather.')}
            </span>
          </div>
        )}

        <div className="row3">
          <div>
            <label htmlFor="days">{t('Days')}</label>
            <input id="days" type="number" min={1} max={10} value={days} onChange={(e) => setDays(e.target.value)} />
          </div>
          <div>
            <label htmlFor="pace">{t('Pace')}</label>
            <select id="pace" value={pace} onChange={(e) => setPace(e.target.value)}>
              {PACES.map((p) => <option key={p.id} value={p.id}>{t(p.label)}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="group">{t('Who is travelling?')}</label>
            <div className="group-row">
              <select id="group" value={groupType} onChange={(e) => setGroupType(e.target.value)}>
                {GROUPS.map((g) => <option key={g} value={g}>{t(g)}</option>)}
              </select>
              <input type="number" min={1} max={40} value={groupSize} onChange={(e) => setGroupSize(e.target.value)} aria-label={t('Group size')} />
            </div>
          </div>
        </div>

        <label>{t('Interests')}</label>
        <div className="checks">
          {INTERESTS.map((i) => (
            <label key={i} className={interests.includes(i) ? 'on' : ''}>
              <input type="checkbox" checked={interests.includes(i)} onChange={() => toggle(interests, setInterests, i)} />
              {t(i)}
            </label>
          ))}
        </div>
        <label className="inline quiet-toggle">
          <input type="checkbox" checked={quiet} onChange={(e) => setQuiet(e.target.checked)} />
          <span>🌿 <b>{t('Spotlight low-traffic heritage')}</b> · {t('prefer hidden gems and quieter towns that need visitors (Bundi, Shekhawati)')}</span>
        </label>

        <label htmlFor="notes">{t('Anything special? (optional)')}</label>
        <textarea id="notes" rows={3} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('e.g. travelling with parents, love pottery and street food, avoid long drives')} />
        <div className="examples">
          {EXAMPLES.map((x) => <button type="button" key={x} className="chip sm" onClick={() => setNotes(t(x))}>{t(x)}</button>)}
        </div>

        {included?.length > 0 && (
          <div className="tip">
            📌 {t('Must include:')} {included.map((i) => tx(i, 'name')).join(', ')}{' '}
            <button type="button" className="linkish" onClick={() => setInclude([])}>{t('remove')}</button>
          </div>
        )}

        <button className="btn" disabled={busy || !cat}>{busy ? t('Planning…') : t('Plan my trip')}</button>
        {busy && (
          <ol className="progress">
            {STEPS.map((s, i) => <li key={s} className={i < step ? 'done' : i === step ? 'now' : ''}>{t(s)}</li>)}
          </ol>
        )}
        {error && <div className="msg err">{error}</div>}
      </form>

      <div ref={out}>{trip && <Itinerary trip={trip} />}</div>
    </>
  )
}
