import { useEffect, useRef, useState } from 'react'
import { api } from '../api.js'
import { useLang } from '../i18n.jsx'

const TYPES = [
  { id: 'buy', label: '🛍️ Buy a piece' },
  { id: 'bulk', label: '📦 Bulk / shop order' },
  { id: 'workshop', label: '🧑‍🏫 Book a workshop' },
  { id: 'custom', label: '✏️ Custom order' },
]

/** Buyer → artisan request. This is the income channel: every request is a lead for the maker. */
export default function EnquiryBox({ item, initialType = 'buy', autoScroll = false }) {
  const { t } = useLang()
  const box = useRef(null)
  useEffect(() => {
    if (autoScroll) setTimeout(() => box.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300)
  }, [autoScroll])
  const [type, setType] = useState(initialType)
  const [f, setF] = useState({ message: '', quantity: 1, name: '', contact: '', budget: '' })
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null)
  const [error, setError] = useState('')
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const phone = (item.contact_public || '').replace(/\D/g, '')

  async function send(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      setDone(await api.enquire({ targetId: item.id, type, ...f, quantity: Number(f.quantity) || 1 }))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    const wa = phone.length >= 10 ? `https://wa.me/${phone.length === 10 ? '91' + phone : phone}?text=${encodeURIComponent(`Namaste! I found you on Sanjeevika. ${f.message}`)}` : ''
    return (
      <div className="panel enquiry done" id="enquire">
        <h3>✅ {t('Request sent to the artisan')}</h3>
        <p>{done.relay ? t('Our team and partner craft organisations will pass your request to makers of this craft and they will contact you.') : t('The artisan will see your request on their Sanjeevika page and reply to you directly.')}</p>
        {wa && <a className="btn" href={wa} target="_blank" rel="noopener noreferrer">💬 {t('Message on WhatsApp now')}</a>}
        <p className="meta">{t('Buying directly means 100% of the price reaches the maker. No middleman, no commission.')}</p>
      </div>
    )
  }

  return (
    <form className="panel enquiry" id="enquire" ref={box} onSubmit={send}>
      <h3>🤝 {t('Buy directly from the maker')}</h3>
      <p className="meta">{t('Your request goes straight to the artisan, with zero commission. It is how Sanjeevika turns visitors into income.')}</p>
      <div className="seg wrap-seg">
        {TYPES.map((x) => (
          <button type="button" key={x.id} className={type === x.id ? 'on' : ''} onClick={() => setType(x.id)}>{t(x.label)}</button>
        ))}
      </div>
      <textarea rows={3} maxLength={600} required value={f.message} onChange={set('message')}
        placeholder={t(type === 'workshop' ? 'e.g. a 2-hour block-printing class for 6 people next Saturday' : type === 'bulk' ? 'e.g. 50 blue pottery plates for our hotel, Diwali gifting' : 'What would you like? Size, colour, use…')} />
      <div className="row3">
        <div><label>{t(type === 'workshop' ? 'People' : 'Quantity')}</label><input type="number" min={1} value={f.quantity} onChange={set('quantity')} /></div>
        <div><label>{t('Budget (optional)')}</label><input type="text" maxLength={40} value={f.budget} onChange={set('budget')} placeholder="₹" /></div>
        <div><label>{t('Your name')}</label><input type="text" maxLength={40} value={f.name} onChange={set('name')} /></div>
      </div>
      <label>{t('Phone or email (so the artisan can reply) *')}</label>
      <input type="text" maxLength={40} required value={f.contact} onChange={set('contact')} />
      {error && <div className="msg err">{error}</div>}
      <button className="btn" disabled={busy}>{busy ? t('Sending…') : t('Send request to artisan')}</button>
    </form>
  )
}
