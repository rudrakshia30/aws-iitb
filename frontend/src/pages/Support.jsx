import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api.js'
import { useCatalog } from '../hooks.js'
import { useLang } from '../i18n.jsx'
import Photo from '../components/Photo.jsx'

const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')

/** Community-backed fundraisers for at-risk crafts (pledges of intent; no payment is collected in this prototype). */
export default function Support() {
  const { t, tx } = useLang()
  const { cat, error } = useCatalog(true)
  const [totals, setTotals] = useState({})
  const [amount, setAmount] = useState({})
  const [msg, setMsg] = useState({})

  if (error) return <div className="msg err">{error}</div>
  if (!cat) return <div className="spin">{t('Loading…')}</div>
  const craft = Object.fromEntries(cat.crafts.map((c) => [c.id, c]))
  const cityName = Object.fromEntries(cat.cities.map((c) => [c.id, tx(c, 'name')]))

  async function pledge(f) {
    const a = Number(amount[f.id] || 500)
    setMsg((m) => ({ ...m, [f.id]: '' }))
    try {
      const r = await api.pledge(f.id, a)
      setTotals((s) => ({ ...s, [f.id]: r }))
      setMsg((m) => ({ ...m, [f.id]: t('Thank you! Your pledge of {a} is recorded.', { a: inr(a) }) }))
    } catch (e) {
      setMsg((m) => ({ ...m, [f.id]: e.message }))
    }
  }

  return (
    <>
      <div className="panel">
        <h2>💛 {t('Community-backed fundraisers')}</h2>
        <p>{t('Some crafts survive in only a few families. These fundraisers help them buy materials, train apprentices and keep the tradition alive.')}</p>
        <p className="meta">{t('Prototype: pledges are recorded as intentions only. No money is collected; payments with verified artisan bank accounts are on our roadmap.')}</p>
      </div>
      <div className="grid">
        {cat.funds.map((f) => {
          const c = craft[f.craft_id]
          const got = totals[f.id]?.pledged_inr ?? f.pledged_inr
          const backers = totals[f.id]?.backers ?? f.backers
          const pct = Math.min(100, Math.round((got / f.goal_inr) * 100))
          return (
            <div className="card" key={f.id}>
              {c && <Photo item={c} />}
              <div className="badges"><span className="badge community">{t('At-risk craft')}</span>{c?.gi && <span className="badge gi">✔ {t('GI-tagged craft')}</span>}</div>
              <h3>{tx(f, 'title')}</h3>
              <div className="meta">📍 {cityName[f.city]} · {c && <Link to={`/p/${c.id}`}>{tx(c, 'name')}</Link>}</div>
              <p>{tx(f, 'need')}</p>
              <div className="progress-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: pct + '%' }} /></div>
              <div className="meta"><b>{inr(got)}</b> {t('pledged of')} {inr(f.goal_inr)} · {backers} {t('supporters')}</div>
              <div className="pledge-row">
                <select value={amount[f.id] || 500} onChange={(e) => setAmount((s) => ({ ...s, [f.id]: e.target.value }))} aria-label={t('Amount')}>
                  {[100, 500, 1000, 2500, 5000].map((a) => <option key={a} value={a}>{inr(a)}</option>)}
                </select>
                <button className="btn sm" onClick={() => pledge(f)}>{t('Pledge support')}</button>
              </div>
              {msg[f.id] && <div className="msg ok">{msg[f.id]}</div>}
            </div>
          )
        })}
      </div>
    </>
  )
}
