import { useEffect, useRef, useState } from 'react'
import { api } from '../api.js'
import { useLang } from '../i18n.jsx'

/** Reads text aloud with Amazon Polly (falls back to the browser voice in demo mode). */
export default function ListenButton({ text, lang = 'en', label }) {
  const { t } = useLang()
  const [state, setState] = useState('idle') // idle | loading | playing
  const audio = useRef(null)

  useEffect(() => () => stop(), []) // eslint-disable-line react-hooks/exhaustive-deps

  function stop() {
    audio.current?.pause()
    audio.current = null
    if (window.speechSynthesis) window.speechSynthesis.cancel()
    setState('idle')
  }

  async function play() {
    if (state !== 'idle') return stop()
    if (!text) return
    setState('loading')
    try {
      const res = await api.speak(text.slice(0, 1500), lang)
      if (res.audio_base64) {
        const a = new Audio(`data:audio/mp3;base64,${res.audio_base64}`)
        audio.current = a
        a.onended = () => setState('idle')
        await a.play()
        setState('playing')
      } else if (window.speechSynthesis) {
        const u = new SpeechSynthesisUtterance(text)
        u.lang = lang === 'hi' ? 'hi-IN' : 'en-IN'
        u.onend = () => setState('idle')
        window.speechSynthesis.speak(u)
        setState('playing')
      } else {
        setState('idle')
      }
    } catch (e) {
      console.error(e)
      setState('idle')
      alert(e.message || 'Could not play audio')
    }
  }

  const text_ = state === 'loading' ? t('Loading…') : state === 'playing' ? '■ ' + t('Stop') : label || (lang === 'hi' ? '🔊 सुनें' : '🔊 ' + t('Listen'))
  return (
    <button type="button" className="btn alt sm" onClick={play} aria-live="polite">
      {text_}
    </button>
  )
}
