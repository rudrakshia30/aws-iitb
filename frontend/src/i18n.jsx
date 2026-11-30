import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import HI from './hi.js'

const LangContext = createContext({ lang: 'en', setLang: () => {}, t: (s) => s, tx: (i, f) => i?.[f] })

/**
 * Site-wide language. t('English text') returns the Hindi interface string when Hindi is chosen.
 * tx(item, field) returns Hindi catalogue content (translated by Amazon Translate on the server) when available.
 */
export function LangProvider({ children }) {
  const [lang, setLangState] = useState(() => localStorage.getItem('sj-lang') || 'en')
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  const value = useMemo(() => {
    const setLang = (l) => {
      localStorage.setItem('sj-lang', l)
      setLangState(l)
    }
    const t = (s, vars) => {
      let out = lang === 'hi' ? HI[s] || s : s
      if (vars) Object.entries(vars).forEach(([k, v]) => (out = out.replaceAll(`{${k}}`, v)))
      return out
    }
    const tx = (item, field) => {
      if (!item) return ''
      if (lang === 'hi') {
        const h = item.hi || item.i18n_hi
        if (h && h[field] && (typeof h[field] === 'string' || Array.isArray(h[field]))) return h[field]
      }
      return item[field]
    }
    return { lang, setLang, t, tx }
  }, [lang])
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>
}

export const useLang = () => useContext(LangContext)

export function LangSwitch() {
  const { lang, setLang } = useLang()
  return (
    <label className="lang-switch">
      <span aria-hidden="true">🌐</span>
      <span className="sr-only">Language / भाषा</span>
      <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Language / भाषा">
        <option value="en">English</option>
        <option value="hi">हिन्दी</option>
      </select>
    </label>
  )
}
