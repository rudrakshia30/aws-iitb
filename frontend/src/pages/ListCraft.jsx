import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, isDemo, loadCatalog, uploadFile } from '../api.js'
import { blobToDataUrl, compressImage } from '../media.js'
import VoiceRecorder from '../components/VoiceRecorder.jsx'
import ArtisanGuide from '../components/ArtisanGuide.jsx'
import { useLang } from '../i18n.jsx'

const STEPS = [
  { key: 'upload', label: 'Uploading photos and voice note to Amazon S3' },
  { key: 'transcribe', label: 'Amazon Transcribe is listening (Hindi / English)' },
  { key: 'write', label: 'Amazon Bedrock writes the listing and checks the photos; Amazon Translate makes it bilingual' },
]

export default function ListCraft() {
  const navigate = useNavigate()
  const { t } = useLang()
  const top = useRef(null)
  const [demo, setDemo] = useState(false)
  const [cities, setCities] = useState([])
  const [f, setF] = useState({ name: '', craft: '', city: 'jaipur', area: '', notes: '', contact: '' })
  const [showContact, setShowContact] = useState(false)
  const [consent, setConsent] = useState(false)
  const [gps, setGps] = useState(null)
  const [audio, setAudio] = useState(null)
  const [photos, setPhotos] = useState([])
  const [listening, setListening] = useState('')
  const [stage, setStage] = useState('form') // form | working | preview | done
  const [status, setStatus] = useState({})
  const [draft, setDraft] = useState(null)
  const [lang, setLang] = useState('en')
  const [error, setError] = useState('')
  const [publishing, setPublishing] = useState(false)
  const [published, setPublished] = useState(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    isDemo().then(setDemo)
    loadCatalog().then((c) => setCities(c.cities)).catch(() => {})
  }, [])
  useEffect(() => {
    top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [stage])

  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const mark = (key, value) => setStatus((s) => ({ ...s, [key]: value }))

  // Quick dictation in the browser (Chrome / Edge). The recorded voice note below uses Amazon Transcribe instead.
  function dictate(code) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) return setError('Live dictation works in Chrome or Edge. You can record a voice note below instead.')
    const rec = new SR()
    rec.lang = code
    rec.interimResults = false
    rec.onresult = (e) => setF((s) => ({ ...s, notes: `${s.notes} ${e.results[0][0].transcript}`.trim() }))
    rec.onend = rec.onerror = () => setListening('')
    setListening(code)
    rec.start()
  }

  async function addPhotos(e) {
    setError('')
    const files = Array.from(e.target.files || []).slice(0, 3 - photos.length)
    e.target.value = ''
    try {
      const out = []
      for (const file of files) {
        const blob = await compressImage(file)
        out.push({ blob, url: URL.createObjectURL(blob) })
      }
      setPhotos((p) => [...p, ...out].slice(0, 3))
    } catch (err) {
      setError(err.message)
    }
  }

  function useMyLocation() {
    if (!navigator.geolocation) return setError('Location is not available in this browser.')
    navigator.geolocation.getCurrentPosition(
      (pos) => setGps({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => setError('Could not get your location. Your pin will be placed near the city centre.'),
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  async function generate(e) {
    e.preventDefault()
    setError('')
    if (!f.craft.trim()) return setError('Please tell us which craft you make.')
    if (!audio && !f.notes.trim()) return setError('Please speak, type or record a few lines about your craft.')
    if (!consent) return setError('Please tick the box to agree that the listing can be shown publicly.')
    setStage('working')
    setStatus({})
    try {
      mark('upload', 'now')
      const files = photos.map(() => ({ contentType: 'image/jpeg' }))
      if (audio) files.push({ contentType: audio.type })
      let uploads = []
      if (files.length) {
        uploads = (await api.uploads(files)).uploads
        await Promise.all(uploads.map((u, i) => uploadFile(u, i < photos.length ? photos[i].blob : audio.blob)))
      }
      const photoKeys = uploads.slice(0, photos.length).map((u) => u.key)
      mark('upload', 'done')

      let transcript = ''
      if (audio) {
        mark('transcribe', 'now')
        try {
          const { job } = await api.startTranscribe(uploads[uploads.length - 1].key)
          const started = Date.now()
          for (;;) {
            await new Promise((r) => setTimeout(r, 2500))
            const res = await api.getTranscribe(job)
            if (res.status === 'COMPLETED') {
              transcript = res.text
              break
            }
            if (res.status === 'FAILED') throw new Error(`Transcription failed: ${res.error}`)
            if (Date.now() - started > 150000) throw new Error('Transcription is taking too long.')
          }
          mark('transcribe', 'done')
        } catch (err) {
          // Transcribe unavailable (e.g. restricted account): continue with what the artisan dictated or typed
          console.warn('Voice-note transcription unavailable:', err)
          mark('transcribe', 'skip')
          if (!f.notes.trim()) {
            throw new Error(t('Voice-note transcription is not available right now. Please tap “🎤 हिन्दी में बोलें” above to speak (live dictation), or type a few lines.'))
          }
        }
      } else mark('transcribe', 'skip')

      mark('write', 'now')
      const photoPreviews = demo ? await Promise.all(photos.map((p) => compressImage(p.blob, 600, 0.7).then(blobToDataUrl))) : undefined
      const d = await api.draft({
        name: f.name.trim(), craft: f.craft.trim(), city: f.city, area: f.area.trim(),
        ...(gps || {}), transcript, notes: f.notes.trim(), photoKeys,
        contact: f.contact.trim(), showContact, consent, photoPreviews,
      })
      mark('write', 'done')
      setDraft({ ...d, transcript: d.transcript || transcript, local_photos: photos.map((p) => p.url) })
      setStage('preview')
    } catch (err) {
      setError(err.message)
      setStage('form')
    }
  }

  async function publish() {
    setPublishing(true)
    setError('')
    try {
      const item = await api.publish(draft.id)
      await loadCatalog(true)
      setPublished(item)
      setStage('done')
    } catch (err) {
      setError(err.message)
    } finally {
      setPublishing(false)
    }
  }

  const v = draft && lang === 'hi' && draft.i18n_hi?.title ? { ...draft, ...draft.i18n_hi } : draft
  const check = draft?.photo_check

  return (
    <div ref={top}>
      {stage === 'form' && <ArtisanGuide />}
      {stage === 'done' && published && (() => {
        const myUrl = `${window.location.origin}/my/${published.id}?k=${published.owner_token}`
        return (
          <div className="panel done-panel">
            <h2>🎉 {t('Your craft is live on Sanjeevika!')}</h2>
            <p>{t('Buyers can now find you, send requests and plan visits to your workshop.')}</p>
            <div className="tip">
              🔐 <b>{t('Your private page for buyer requests')}</b>
              <p className="meta">{t('Save this link (bookmark it or send it to yourself on WhatsApp). Only you can see the requests on it.')}</p>
              <code className="secret">{myUrl}</code>
              <div className="actions">
                <button className="btn sm" onClick={() => navigator.clipboard?.writeText(myUrl).then(() => setCopied(true))}>{copied ? '✔ ' + t('Copied') : '📋 ' + t('Copy link')}</button>
                <a className="btn alt sm" href={`https://wa.me/?text=${encodeURIComponent(t('My Sanjeevika buyer requests page:') + ' ' + myUrl)}`} target="_blank" rel="noopener noreferrer">💬 {t('Send to my WhatsApp')}</a>
              </div>
            </div>
            <div className="actions">
              <button className="btn" onClick={() => navigate(`/my/${published.id}?k=${published.owner_token}`)}>📥 {t('Open my requests page')}</button>
              <button className="btn alt" onClick={() => navigate(`/p/${published.id}`)}>👀 {t('See my public listing')}</button>
            </div>
          </div>
        )
      })()}
      {stage === 'form' && (
        <form className="panel" onSubmit={generate}>
          <h2>{t('List your craft by speaking')}</h2>
          <p className="meta">
            {t('Speak or type in Hindi or English. Add a voice note and photos if you can: Amazon Transcribe turns speech into text, Amazon Bedrock writes an honest listing and checks the photos, Amazon Rekognition screens them, Amazon Comprehend hides personal details, and Amazon Translate makes it bilingual.')}
          </p>
          <div className="row">
            <div>
              <label htmlFor="name">{t('Your name (optional)')}</label>
              <input id="name" type="text" maxLength={60} value={f.name} onChange={set('name')} />
            </div>
            <div>
              <label htmlFor="craft">{t('Craft *')}</label>
              <input id="craft" type="text" maxLength={60} value={f.craft} onChange={set('craft')} placeholder="e.g. Blue pottery / नीली मिट्टी के बर्तन" />
            </div>
          </div>
          <div className="row">
            <div>
              <label htmlFor="city">{t('City *')}</label>
              <select id="city" value={f.city} onChange={set('city')}>
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="area">{t('Area / village (optional)')}</label>
              <input id="area" type="text" maxLength={80} value={f.area} onChange={set('area')} />
            </div>
          </div>

          <label htmlFor="notes">{t('About your craft *')}</label>
          <textarea id="notes" rows={5} maxLength={2000} value={f.notes} onChange={set('notes')} placeholder={t('Tell visitors about your craft, how you make it, and what visitors can do…')} />
          <div>
            <button type="button" className={'mic' + (listening === 'hi-IN' ? ' rec' : '')} onClick={() => dictate('hi-IN')}>{t('🎤 हिन्दी में बोलें')}</button>
            <button type="button" className={'mic' + (listening === 'en-IN' ? ' rec' : '')} onClick={() => dictate('en-IN')}>{t('🎤 Speak English')}</button>
          </div>

          <label>{t('Or record a voice note (up to 90 seconds, Amazon Transcribe)')}</label>
          <VoiceRecorder onChange={setAudio} />

          <label>{t('Photos of your work (up to 3, optional; checked by AI)')}</label>
          <div className="thumbs">
            {photos.map((p, i) => (
              <div className="thumb" key={p.url}>
                <img src={p.url} alt={`Photo ${i + 1}`} />
                <button type="button" aria-label="Remove photo" onClick={() => setPhotos((ps) => ps.filter((x) => x !== p))}>×</button>
              </div>
            ))}
            {photos.length < 3 && (
              <label className="thumb add">
                + {t('Add photo')}
                <input type="file" accept="image/*" multiple onChange={addPhotos} hidden />
              </label>
            )}
          </div>

          <div className="row">
            <div>
              <label htmlFor="contact">{t('Phone / contact (optional)')}</label>
              <input id="contact" type="text" maxLength={30} value={f.contact} onChange={set('contact')} />
              <label className="inline">
                <input type="checkbox" checked={showContact} onChange={(e) => setShowContact(e.target.checked)} /> {t('Show my number on the listing')}
              </label>
            </div>
            <div>
              <label>{t('Map pin')}</label>
              <button type="button" className="btn alt sm" onClick={useMyLocation}>{gps ? '📍 ' + t('Location added') : '📍 ' + t('Use my current location')}</button>
              <div className="meta">{t('Without it, your pin is placed near the city centre.')}</div>
            </div>
          </div>

          <label className="inline consent">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> {t('I agree this information (including contact, if I choose to show it) can be shown publicly.')}
          </label>
          {error && <div className="msg err">{error}</div>}
          <button className="btn">{t('Create my listing')}</button>
        </form>
      )}

      {stage === 'working' && (
        <div className="panel">
          <h2>{t('Creating your listing…')}</h2>
          <ol className="progress">
            {STEPS.map((s) => (
              <li key={s.key} className={status[s.key] === 'done' ? 'done' : status[s.key] === 'now' ? 'now' : status[s.key] === 'skip' ? 'skip' : ''}>
                {t(s.label)}
                {status[s.key] === 'skip' ? ' (' + t('skipped') + ')' : ''}
              </li>
            ))}
          </ol>
        </div>
      )}

      {stage === 'preview' && v && (
        <div className="panel">
          <h2>{t('Preview your listing')}</h2>
          <div className="seg">
            <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>English</button>
            <button className={lang === 'hi' ? 'on' : ''} onClick={() => setLang('hi')}>हिन्दी</button>
          </div>
          {photos.length > 0 && check && (
            <div className={'msg ' + (draft.verified ? 'ok' : 'warn')}>
              {draft.verified ? '✔ ' + t('Photo check passed:') + ' ' : '⚠ ' + t('Photo check:') + ' '}
              {check.notes} {check.confidence && `(confidence: ${check.confidence})`}
            </div>
          )}
          {!draft.ai_written && (
            <div className="msg info">{t('The AI writer was unavailable, so this listing uses your own words. You can still publish it.')}</div>
          )}
          <div className="thumbs">
            {(draft.local_photos || []).map((u) => (
              <div className="thumb" key={u}><img src={u} alt="" /></div>
            ))}
          </div>
          <h3>{v.title}</h3>
          <p className="meta">{v.tagline}</p>
          <p>{v.story_en}</p>
          {v.process?.length > 0 && (
            <>
              <h4>{t('How it is made')}</h4>
              <ol>{v.process.map((s, i) => <li key={i}>{s}</li>)}</ol>
            </>
          )}
          {v.what_you_can_do?.length > 0 && (
            <>
              <h4>{t('What visitors can do')}</h4>
              <ul>{v.what_you_can_do.map((s, i) => <li key={i}>{s}</li>)}</ul>
            </>
          )}
          {draft.transcript && (
            <details>
              <summary>{t('What we heard (transcript)')}</summary>
              <p className="meta">{draft.transcript}</p>
            </details>
          )}
          {error && <div className="msg err">{error}</div>}
          <div className="actions">
            <button className="btn" onClick={publish} disabled={publishing}>{publishing ? t('Publishing…') : '✅ ' + t('Publish to the map')}</button>
            <button className="btn alt" onClick={() => setStage('form')}>✏️ {t('Edit details')}</button>
          </div>
          <p className="meta">{t('Published listings show as “Community listing · unverified” until our team reviews them.')}</p>
        </div>
      )}
    </div>
  )
}
