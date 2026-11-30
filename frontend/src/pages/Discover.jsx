import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, allItems, uploadFile } from '../api.js'
import { useCatalog } from '../hooks.js'
import { useLang } from '../i18n.jsx'
import { compressImage } from '../media.js'
import { catInfo } from '../data.js'
import Photo from '../components/Photo.jsx'

/** Point & discover: photograph a monument or craft, Amazon Rekognition + Bedrock find it in our catalog. */
export default function Discover() {
  const { t, tx } = useLang()
  const { cat } = useCatalog()
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState(null)
  const [error, setError] = useState('')

  async function pick(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    setRes(null)
    setBusy(true)
    try {
      const blob = await compressImage(file, 1024, 0.8)
      setPreview(URL.createObjectURL(blob))
      const { uploads } = await api.uploads([{ contentType: 'image/jpeg' }])
      await uploadFile(uploads[0], blob)
      setRes(await api.identify(uploads[0].key))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const byId = cat ? Object.fromEntries(allItems(cat).map((i) => [i.id, i])) : {}
  const cityName = cat ? Object.fromEntries(cat.cities.map((c) => [c.id, tx(c, 'name')])) : {}

  return (
    <div className="panel">
      <h2>📷 {t('Snap & Discover')}</h2>
      <p className="meta">
        {t('Saw a beautiful pot, a painted wall or a fort? Take or upload a photo. Amazon Rekognition reads the image and Amazon Bedrock matches it to verified places and crafts, so you can learn its story and meet its makers.')}
      </p>
      <label className="btn upload-btn">
        {busy ? t('Looking…') : t('📸 Take or upload a photo')}
        <input type="file" accept="image/*" capture="environment" onChange={pick} hidden disabled={busy} />
      </label>
      {error && <div className="msg err">{error}</div>}
      <div className="discover-grid">
        {preview && <img className="discover-photo" src={preview} alt={t('Your photo')} />}
        {res && (
          <div>
            {res.description && <p className="lead-text">{res.description}</p>}
            {res.labels?.length > 0 && (
              <p className="meta">
                {t('Amazon Rekognition sees:')} {res.labels.slice(0, 8).join(', ')}
              </p>
            )}
            <h3>{res.matches.length ? t('Best matches') : t('No confident match yet. Try a clearer photo.')}</h3>
            {res.matches.map((m) => {
              const it = byId[m.id]
              if (!it) return null
              return (
                <Link key={m.id} to={`/p/${m.id}`} className="stop">
                  <Photo item={it} small />
                  <div className="stopbody">
                    <b>{catInfo(it).icon} {tx(it, 'name')}</b>
                    <span className="meta"> · {cityName[it.city]}</span>
                    <span className={'badge ' + (m.confidence === 'high' ? 'gi' : '')}>{t(m.confidence)}</span>
                    <div className="meta">{m.why}</div>
                  </div>
                </Link>
              )
            })}
            <p className="meta">{res.source === 'bedrock' ? t('Matched by Amazon Bedrock (Nova) using Rekognition labels.') : res.source === 'rekognition' ? t('Matched from Amazon Rekognition labels.') : ''}</p>
          </div>
        )}
      </div>
    </div>
  )
}
