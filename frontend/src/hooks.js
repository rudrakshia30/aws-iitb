import { useEffect, useState } from 'react'
import { loadCatalog } from './api.js'
import { useLang } from './i18n.jsx'

/** Loads the catalog in the current language (Hindi content comes from Amazon Translate via the API). */
export function useCatalog(force = false) {
  const { lang } = useLang()
  const [cat, setCat] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    loadCatalog(force, lang)
      .then((c) => alive && setCat(c))
      .catch((e) => alive && setError(e.message))
    return () => {
      alive = false
    }
  }, [lang]) // eslint-disable-line react-hooks/exhaustive-deps
  return { cat, error }
}
