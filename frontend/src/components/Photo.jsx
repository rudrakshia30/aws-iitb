import { useEffect, useState } from 'react'
import { catInfo, wikiPhoto } from '../data.js'

/** Item photo: the artisan's own upload if any, otherwise a freely licensed Wikipedia photo, otherwise an emoji. */
export default function Photo({ item, small = false, tall = false }) {
  const own = item?.photo_urls?.[0]
  const [wiki, setWiki] = useState(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let alive = true
    setWiki(null)
    setLoaded(false)
    if (!own && item?.photo_q) wikiPhoto(item.photo_q).then((p) => alive && setWiki(p))
    return () => {
      alive = false
    }
  }, [own, item?.photo_q])

  const src = own || wiki?.src
  const cls = 'photo' + (small ? ' sm' : '') + (tall ? ' tall' : '')
  return (
    <div className={cls}>
      <span className="photo-emoji" aria-hidden="true">
        {catInfo(item).icon}
      </span>
      {src && <img src={src} alt="" loading="lazy" onLoad={() => setLoaded(true)} className={loaded ? 'in' : ''} />}
      {!small && loaded && wiki && !own && (
        // a span, not <a>: the photo often sits inside a card link, and links cannot be nested
        <span
          className="credit"
          role="link"
          tabIndex={0}
          title={`Photo: ${wiki.title} (Wikipedia)`}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            window.open(`https://en.wikipedia.org/wiki/${encodeURIComponent(wiki.title.replace(/ /g, '_'))}`, '_blank', 'noopener')
          }}
        >
          📷 Wikipedia
        </span>
      )}
    </div>
  )
}
