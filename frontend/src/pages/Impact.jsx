import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api.js'
import { useLang } from '../i18n.jsx'

function Bars({ data }) {
  const entries = Object.entries(data || {}).filter(([, v]) => v > 0)
  const max = Math.max(1, ...entries.map(([, v]) => v))
  if (!entries.length) return <p className="meta">—</p>
  return (
    <div className="bars">
      {entries.sort((a, b) => b[1] - a[1]).map(([k, v]) => (
        <div className="bar-row" key={k}>
          <span>{k}</span>
          <div><i style={{ width: `${(v / max) * 100}%` }} /></div>
          <b>{v}</b>
        </div>
      ))}
    </div>
  )
}

/** Overall progress of the whole platform (live from DynamoDB; the same numbers go to CloudWatch). */
export default function Impact() {
  const { t } = useLang()
  const [d, setD] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    api.insights().then(setD).catch((e) => setError(e.message))
  }, [])
  if (error) return <div className="msg err">{error}</div>
  if (!d) return <div className="spin">{t('Loading…')}</div>
  const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')

  const income = [
    [d.artisans_listed, t('artisans listed by voice')],
    [d.buyer_enquiries, t('buyer requests sent to artisans')],
    [d.bulk_enquiries, t('bulk / shop orders')],
    [d.workshop_requests, t('workshop bookings')],
    [d.maker_visits_planned, t('maker visits in trip plans')],
    [inr(d.pledged_inr), t('pledged to at-risk crafts')],
  ]
  const reach = [
    [d.crafts_covered, t('craft traditions')],
    [d.places, t('heritage places')],
    [d.cities, t('destinations')],
    [d.trips_planned, t('trips planned')],
    [d.low_traffic_stops, t('visits to low-traffic towns')],
    [d.reviews, t('reviews')],
    [d.geo_verified_reviews, t('geo-verified reviews')],
  ]
  return (
    <>
      <div className="panel">
        <h2>📊 {t('Platform progress')}</h2>
        <p className="meta">{t('Live totals for the whole Sanjeevika platform, updated every minute.')}</p>
        <h3>💰 {t('Income opportunities created for artisans')}</h3>
        <div className="kpis">{income.map(([v, l]) => <div className="kpi" key={l}><b>{v}</b><span>{l}</span></div>)}</div>
        <h3>🌍 {t('Reach')}</h3>
        <div className="kpis">{reach.map(([v, l]) => <div className="kpi soft" key={l}><b>{v}</b><span>{l}</span></div>)}</div>
      </div>
      <div className="row">
        <div className="panel"><h3>{t('Buyer requests by city')}</h3><Bars data={d.enquiries_by_city} /></div>
        <div className="panel"><h3>{t('Most-requested crafts and makers')}</h3><Bars data={Object.fromEntries(d.top_enquired || [])} /></div>
      </div>
      <div className="row">
        <div className="panel"><h3>{t('Maker visits planned by city')}</h3><Bars data={d.visits_by_city} /></div>
        <div className="panel"><h3>{t('Artisan listings by city')}</h3><Bars data={d.listings_by_city} /></div>
      </div>
      <div className="panel">
        <h3>⚠️ {t('Crafts that still need buyers')}</h3>
        <table className="table">
          <thead><tr><th>{t('Craft')}</th><th>{t('City')}</th><th>{t('Planned visits')}</th><th>{t('Listings')}</th><th>{t('Fundraiser')}</th></tr></thead>
          <tbody>
            {(d.least_supported_crafts || []).map((c) => (
              <tr key={c.id}>
                <td><Link to={`/p/${c.id}?enquire=bulk`}>{c.name}</Link></td><td>{c.city}</td><td>{c.planned_visits}</td><td>{c.community_listings}</td>
                <td>{c.fundraiser ? <Link to="/fundraisers">✔ {t('Active')}</Link> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="meta">{t('Review sentiment (Amazon Comprehend)')}: {Object.entries(d.sentiment || {}).map(([k, v]) => `${t(k)} ${v}`).join(' · ') || '—'} · {t('Updated')}: {new Date(d.generated_at).toLocaleString()}</p>
    </>
  )
}
