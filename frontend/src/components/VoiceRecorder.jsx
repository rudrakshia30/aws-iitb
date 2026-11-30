import { useEffect, useRef, useState } from 'react'
import { pickAudioMime } from '../media.js'
import { useLang } from '../i18n.jsx'

const MAX_SECONDS = 90

/** Records a voice note. onChange({ blob, type }) or onChange(null). */
export default function VoiceRecorder({ onChange }) {
  const { t } = useLang()
  const [state, setState] = useState('idle') // idle | recording | done
  const [seconds, setSeconds] = useState(0)
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const rec = useRef(null)
  const timer = useRef(null)

  useEffect(() => () => {
    clearInterval(timer.current)
    rec.current?.stream?.getTracks().forEach((t) => t.stop())
  }, [])

  async function start() {
    setError('')
    const mime = pickAudioMime()
    if (mime === null || !navigator.mediaDevices?.getUserMedia) {
      setError(t('Voice recording is not supported in this browser. Please type instead.'))
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
      const chunks = []
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data)
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        const type = (mr.mimeType || mime || 'audio/webm').split(';')[0]
        const blob = new Blob(chunks, { type })
        setUrl(URL.createObjectURL(blob))
        setState('done')
        onChange?.({ blob, type })
      }
      mr.stream = stream
      rec.current = mr
      mr.start()
      setSeconds(0)
      setState('recording')
      timer.current = setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= MAX_SECONDS) stop()
          return s + 1
        })
      }, 1000)
    } catch {
      setError('Microphone permission was denied. You can type instead.')
    }
  }

  function stop() {
    clearInterval(timer.current)
    if (rec.current?.state === 'recording') rec.current.stop()
  }

  function reset() {
    setUrl('')
    setState('idle')
    setSeconds(0)
    onChange?.(null)
  }

  return (
    <div className="recorder">
      {state === 'idle' && (
        <button type="button" className="btn alt sm" onClick={start}>
          🎙️ {t('Record a voice note')}
        </button>
      )}
      {state === 'recording' && (
        <div className="recording">
          <span className="rec-dot" /> {t('Recording…')} {seconds}s / {MAX_SECONDS}s
          <button type="button" className="btn sm" onClick={stop}>
            {t('Stop')}
          </button>
        </div>
      )}
      {state === 'done' && (
        <div className="recording">
          <audio src={url} controls />
          <button type="button" className="btn alt sm" onClick={reset}>
            {t('Record again')}
          </button>
        </div>
      )}
      {error && <p className="msg err">{error}</p>}
    </div>
  )
}
