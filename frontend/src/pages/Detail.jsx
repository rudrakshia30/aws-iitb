import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, allItems } from '../api.js'
import { useCatalog } from '../hooks.js'
import { useLang } from '../i18n.jsx'
import { catInfo, fmtMin, itemName, kindOf, nearby } from '../data.js'
import { Badges } from '../components/ItemCard.jsx'
import Photo from '../components/Photo.jsx'
import ListenButton from '../components/ListenButton.jsx'
import MapView from '../components/MapView.jsx'
import EnquiryBox from '../components/EnquiryBox.jsx'

function Stars({ n }) {
  return <span className="stars" aria-label={`${n} / 5`}>{'★★★★★'.slice(0, Math.round(n))}<i>{'★★★★★'.slice(Math.round(n))}</i></span>
}

/** Reviews with GPS "verified visit" check-in, Comprehend-moderated text, and community reporting. */
function Reviews({ item }) {
  const { t } = useLang()
  const [data, setData] = useState(null)
  const [rating, setRating] = useState(5)
  const [text, setText] = useState('')
  const [name, setName] = useState('')
  const [pos, setPos] = useState(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const load = () => api.reviews(item.id).then(setData).catch(() => setData({ reviews: [], count: 0 }))
  useEffect(() => {
    load()
  }, [item.id]) // eslint-disable-line react-hooks/exhaustive-deps

  function checkIn() {
    if (!navigator.geolocation) return setMsg(t('Location is not available in this browser.'))
    setMsg(t('Checking your location…'))
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPos({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy })
        setMsg(t('Location added. If you are at this place, your review gets a "Verified visit" badge.'))
      },
      () => setMsg(t('Could not get your location. You can still post an unverified review.')),
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    try {
      const r = await api.addReview({ itemId: item.id, rating, text, name, ...(pos || {}) })
      setText('')
      setMsg(r.geo_verified ? t('Thank you! Your review is posted with a Verified visit badge.') : t('Thank you! Your review is posted.'))
      load()
    } catch (err) {
      setMsg(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function report(reviewId) {
    await api.flag({ targetId: item.id, reviewId, reason: 'inappropriate' }).catch(() => {})
    setMsg(t('Thanks for reporting. Reviews reported by 3 people are hidden until checked.'))
  }

  return (
    <div className="panel">
      <h3>⭐ {t('Reviews')} {data?.count ? <span className="meta">· <Stars n={data.average} /> {data.average} ({data.count}) · ✔ {data.geo_verified} {t('verified visits')}</span> : ''}</h3>
      {(data?.reviews || []).map((r) => (
        <div className="review" key={r.id}>
          <div><Stars n={r.rating} /> <b>{r.name}</b> {r.geo_verified && <span className="badge gi">📍 {t('Verified visit')}</span>} {r.sentiment && <span className="meta">· {t(r.sentiment)}</span>}</div>
          <p>{r.text}</p>
          <button className="linkish small" onClick={() => report(r.id)}>⚑ {t('Report')}</button>
        </div>
      ))}
      {data && !data.count && <p className="meta">{t('No reviews yet. Be the first!')}</p>}
      <form onSubmit={submit} className="review-form">
        <div className="star-pick" role="radiogroup" aria-label={t('Rating')}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button type="button" key={n} className={n <= rating ? 'on' : ''} onClick={() => setRating(n)} aria-label={`${n}`}>★</button>
          ))}
        </div>
        <textarea rows={2} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Share your experience (Hindi or English)')} />
        <div className="row">
          <input type="text" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Your name (optional)')} />
          <button type="button" className="btn alt sm" onClick={checkIn}>{pos ? '📍 ' + t('Location added') : '📍 ' + t('I am here: verify my visit')}</button>
        </div>
        <button className="btn sm" disabled={busy || text.trim().length < 3}>{t('Post review')}</button>
        <p className="meta">{t('Reviews are checked by Amazon Comprehend: phone numbers and personal details are hidden, abusive text is blocked, and sentiment feeds our impact dashboard.')}</p>
      </form>
      {msg && <div className="msg info">{msg}</div>}
    </div>
  )
}

export default function Detail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const enquire = params.get('enquire')
  const { t, tx, lang } = useLang()
  const { cat } = useCatalog()
  const [item, setItem] = useState(null)
  const [error, setError] = useState('')
  const [hi, setHi] = useState(null)
  const [hiState, setHiState] = useState('')
  const [flagged, setFlagged] = useState(false)

  useEffect(() => {
    if (!cat) return
    setItem(null)
    setHi(null)
    setHiState('')
    Promise.resolve(allItems(cat).find((i) => i.id === id) || api.item(id))
      .then((it) => {
        setItem(it)
        if (it.i18n_hi && Object.keys(it.i18n_hi).length) setHi(it.i18n_hi)
      })
      .catch((e) => setError(e.message))
  }, [id, cat])

  // Hindi site: fetch the full Hindi version of this page (Amazon Translate, cached on the item)
  useEffect(() => {
    if (lang !== 'hi' || !item || hi || hiState) return
    setHiState('loading')
    api.translateItem(id)
      .then((res) => {
        if (res.demo) setHiState('demo')
        else {
          setHi(res.fields)
          setHiState('')
        }
      })
      .catch(() => setHiState('error'))
  }, [lang, item, hi, hiState, id])

  const points = useMemo(() => (item ? [{ id: item.id, lat: item.lat, lng: item.lng, kind: kindOf(item), label: itemName(item) }] : []), [item])
  const near = useMemo(() => (item && cat ? nearby(item, allItems(cat)) : []), [item, cat])

  if (error) return <div className="msg err">{t('Could not load this page:')} {error}</div>
  if (!item || !cat) return <div className="spin">{t('Loading…')}</div>

  const h = lang === 'hi' ? { ...(item.hi || {}), ...(hi || {}) } : {}
  const pick = (f) => h[f] || item[f]
  const isArtisan = item.type === 'artisan'
  const isCraft = item.type === 'craft'
  const title = isArtisan ? pick('title') : isCraft ? pick('craft') : pick('name')
  const body = isArtisan ? pick('story_en') : isCraft ? pick('story') : pick('desc')
  const city = cat.cities.find((c) => c.id === item.city)
  const speech = [title, isCraft ? pick('desc') : '', body].filter(Boolean).join('. ')
  const makers = isCraft
    ? cat.artisans.filter((a) => a.city === item.city && item.craft.split(/\s+/).some((w) => w.length > 3 && `${a.craft} ${a.title}`.toLowerCase().includes(w.toLowerCase())))
    : []
  const fund = (cat.funds || []).find((f) => f.craft_id === item.id)

  async function reportListing() {
    await api.flag({ targetId: item.id, reason: 'inaccurate or unsafe' }).catch(() => {})
    setFlagged(true)
  }

  return (
    <div className="detail">
      <button className="linkish" onClick={() => navigate(-1)}>← {t('Back')}</button>
      <div className="detail-grid">
        <div>
          <article className="panel">
            <Photo item={item} tall />
            {item.photo_urls?.length > 1 && (
              <div className="thumbs">{item.photo_urls.slice(1).map((p) => <div className="thumb" key={p}><img src={p} alt="" /></div>)}</div>
            )}
            <Badges item={item} />
            <h2 className="detail-title">{title}</h2>
            <div className="meta">
              📍 {tx(city, 'name')}{item.area ? ` · ${pick('area')}` : ''}
              {isArtisan && item.name && item.name !== 'A local artisan' ? ` · ${t('by')} ${item.name}` : ''}
            </div>
            <div className="actions">
              <ListenButton text={speech} lang={lang === 'hi' && (hi || item.hi) ? 'hi' : 'en'} />
              {isCraft && (
                <a className="btn alt sm" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(item.craft + ' ' + city.name + ' craft')}`} target="_blank" rel="noopener noreferrer">
                  ▶ {t('Watch videos of this craft')}
                </a>
              )}
            </div>
            {hiState === 'loading' && <div className="msg info">{t('Translating with Amazon Translate…')}</div>}
            {hiState === 'demo' && <div className="msg info">{t('Demo mode: Amazon Translate shows the Hindi version once deployed.')}</div>}

            {isCraft && <p className="lead-text">{pick('desc')}</p>}
            {isArtisan && item.tagline && <p className="lead-text">{pick('tagline')}</p>}
            <p>{body}</p>
            {lang === 'hi' && hi?.story_original && <p className="meta" lang="hi">{t("Artisan's own words:")} {hi.story_original}</p>}
            {(item.best_time || item.visit_min) && (
              <div className="facts">
                {item.best_time && <span>🕒 {t('Best time:')} {pick('best_time')}</span>}
                {item.visit_min && <span>⏳ {t('Plan for')} {fmtMin(item.visit_min)}</span>}
              </div>
            )}
            {pick('process')?.length > 0 && (<><h4>{t('How it is made')}</h4><ol>{pick('process').map((s, i) => <li key={i}>{s}</li>)}</ol></>)}
            {item.materials?.length > 0 && <p><b>{t('Materials:')}</b> {item.materials.join(', ')}</p>}
            {pick('what_you_can_do')?.length > 0 && (<><h4>{t('What you can do')}</h4><ul>{pick('what_you_can_do').map((s, i) => <li key={i}>{s}</li>)}</ul></>)}
            {item.where && <p><b>{t('Where to see it:')}</b> {pick('where')}</p>}
            {item.tip && <div className="tip">💡 {pick('tip')}</div>}
            {isArtisan && item.contact_public && <div className="tip">📞 {item.contact_public}</div>}
            {isArtisan && item.photo_check && <div className={'msg ' + (item.verified ? 'ok' : 'warn')}>{item.verified ? '✔ ' + t('AI photo check:') : t('Photo check:')} {item.photo_check.notes}</div>}
            {isArtisan && item.tags?.length > 0 && <div className="badges">{item.tags.map((tg) => <span className="badge" key={tg}>#{tg}</span>)}</div>}
            {fund && <div className="tip">💛 {t('This craft is at risk.')} <Link to="/fundraisers">{tx(fund, 'title')} →</Link></div>}

            <div className="actions">
              <Link className="btn" to={`/plan?include=${item.id}`}>✨ {t('Plan a trip that includes this')}</Link>
              {isArtisan && (flagged ? <span className="meta">{t('Reported. Thank you.')}</span> : <button className="linkish" onClick={reportListing}>⚑ {t('Report this listing')}</button>)}
            </div>
          </article>

          {(isCraft || isArtisan) && <EnquiryBox key={item.id + (enquire || '')} item={item} initialType={enquire || (isCraft ? 'bulk' : 'buy')} autoScroll={!!enquire} />}

          {isCraft && (
            <div className="panel">
              <h3>🛍️ {t('Makers you can buy from')}</h3>
              {makers.length ? makers.map((a) => (
                <Link key={a.id} to={`/p/${a.id}`} className="stop">
                  <Photo item={a} small />
                  <div className="stopbody"><b>{tx(a, 'title')}</b><div className="meta">{tx(a, 'tagline')}</div></div>
                </Link>
              )) : <p className="meta">{t('No artisan of this craft has listed here yet.')} <Link to="/artisans">{t('Know one? Help them list by voice.')}</Link></p>}
            </div>
          )}
          <Reviews item={item} />
        </div>

        <aside>
          <div className="panel">
            <h3>{t('On the map')}</h3>
            <MapView points={points} height={260} />
            <a className="meta" href={`https://www.google.com/maps/dir/?api=1&destination=${item.lat},${item.lng}`} target="_blank" rel="noopener noreferrer">{t('Get directions')} ↗</a>
          </div>
          {near.length > 0 && (
            <div className="panel">
              <h3>{t('Nearby')}</h3>
              {near.map((n) => (
                <Link key={n.id} to={`/p/${n.id}`} className="stop">
                  <Photo item={n} small />
                  <div className="stopbody"><b>{catInfo(n).icon} {tx(n, 'name') || itemName(n)}</b><div className="meta">{n.km.toFixed(1)} {t('km away')}</div></div>
                </Link>
              ))}
            </div>
          )}
          {city && (
            <div className="panel">
              <h3>{t('About')} {tx(city, 'name')}</h3>
              <p className="meta">{tx(city, 'intro')}</p>
              <Link to={`/?city=${city.id}`}>{t('Explore all of')} {tx(city, 'name')} →</Link>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
