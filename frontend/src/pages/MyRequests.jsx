import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../api.js'
import { useLang } from '../i18n.jsx'
import ListenButton from '../components/ListenButton.jsx'

const ICON = { buy: '🛍️', bulk: '📦', workshop: '🧑‍🏫', custom: '✏️' }
const LABEL = { buy: 'Wants to buy', bulk: 'Bulk / shop order', workshop: 'Workshop booking', custom: 'Custom order' }

/** The artisan's private page (secret link from publishing): every buyer request, with one-tap call / WhatsApp. */
export default function MyRequests() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const { t, lang } = useLang()
  const [d, setD] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    api.myRequests(id, params.get('k') || '').then(setD).catch((e) => setError(e.message))
  }, [id, params])

  if (error) return <div className="msg err">{t(error)}</div>
  if (!d) return <div className="spin">{t('Loading…')}</div>
  const L = d.listing
  const speech = d.enquiries.length
    ? `${t('You have')} ${d.enquiries.length} ${t('buyer requests')}. ` + d.enquiries.slice(0, 3).map((e) => `${t(LABEL[e.type] || 'Wants to buy')}: ${e.message}`).join('. ')
    : t('No buyer requests yet.')

  return (
    <>
      <div className="panel artisan-hero">
        <h2>📥 {t('My buyer requests')}: {lang === 'hi' && L.i18n_hi?.title ? L.i18n_hi.title : L.title}</h2>
        <p className="meta">{t('This page is private. Keep the link safe. Call or WhatsApp buyers directly; you keep 100% of the money.')}</p>
        <div className="kpis">
          <div className="kpi"><b>{d.enquiries.length}</b><span>{t('buyer requests')}</span></div>
          <div className="kpi"><b>{d.enquiries.filter((e) => e.type === 'bulk').length}</b><span>{t('bulk orders')}</span></div>
          <div className="kpi"><b>{d.enquiries.filter((e) => e.type === 'workshop').length}</b><span>{t('workshop bookings')}</span></div>
          <div className="kpi"><b>{d.reviews}</b><span>{t('reviews')}</span></div>
        </div>
        <div className="actions">
          <ListenButton text={speech} lang={lang} label={'🔊 ' + t('Read my requests aloud')} />
          <Link className="btn alt sm" to={`/p/${L.id}`}>👀 {t('See my public listing')}</Link>
        </div>
      </div>
      {d.enquiries.map((e) => {
        const digits = (e.contact || '').replace(/\D/g, '')
        const phone = digits.length === 10 ? '91' + digits : digits
        return (
          <div className="panel request" key={e.id}>
            <div className="badges"><span className="badge">{ICON[e.type]} {t(LABEL[e.type] || 'Wants to buy')}</span><span className="meta">{new Date(e.created_at).toLocaleString()}</span></div>
            <p className="lead-text">{e.message}</p>
            <div className="facts">
              <span>👤 {e.name}</span>
              <span>🔢 {t('Quantity')}: {e.quantity}</span>
              {e.budget && <span>💰 {e.budget}</span>}
            </div>
            <div className="actions">
              {phone.length >= 10 && <a className="btn sm" href={`tel:+${phone}`}>📞 {t('Call buyer')}</a>}
              {phone.length >= 10 && (
                <a className="btn alt sm" href={`https://wa.me/${phone}?text=${encodeURIComponent('Namaste! I am ' + (L.name || 'the artisan') + ' from Sanjeevika, about your request: ' + e.message)}`} target="_blank" rel="noopener noreferrer">💬 WhatsApp</a>
              )}
              {e.contact.includes('@') && <a className="btn alt sm" href={`mailto:${e.contact}`}>✉️ {t('Email buyer')}</a>}
            </div>
          </div>
        )
      })}
      {!d.enquiries.length && <div className="panel">{t('No buyer requests yet. Share your listing link with customers and on WhatsApp to get your first one.')}</div>}
    </>
  )
}
