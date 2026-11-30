import { Link } from 'react-router-dom'
import Photo from './Photo.jsx'
import { catInfo, fmtMin } from '../data.js'
import { useLang } from '../i18n.jsx'

export function Badges({ item }) {
  const { t } = useLang()
  const info = catInfo(item)
  const low = item.type === 'place' && (item.category === 'hidden' || ['bundi', 'shekhawati'].includes(item.city))
  return (
    <div className="badges">
      {item.type === 'place' && <span className="badge">{info.icon} {t(info.label)}</span>}
      {low && <span className="badge quiet">🌿 {t('Low-traffic gem')}</span>}
      {item.gi && <span className="badge gi">✔ {t('GI-tagged craft')}</span>}
      {item.type === 'craft' && <span className="badge">{t('Curated craft')}</span>}
      {item.type === 'artisan' && item.verified && <span className="badge gi">✔ {t('AI photo-checked')}</span>}
      {item.type === 'artisan' && <span className="badge community">{t('Community listing · unverified')}</span>}
    </div>
  )
}

export default function ItemCard({ item, cityName, onHover, extra, cta, href }) {
  const { t, tx } = useLang()
  const desc = item.type === 'artisan' ? tx(item, 'tagline') || tx(item, 'story_en') : tx(item, 'desc')
  const title = item.type === 'artisan' ? tx(item, 'title') : item.type === 'craft' ? tx(item, 'craft') : tx(item, 'name')
  return (
    <Link to={href || `/p/${item.id}`} className="card card-link" onMouseEnter={() => onHover?.(item.id)} onMouseLeave={() => onHover?.(null)}>
      <Photo item={item} />
      <Badges item={item} />
      <h3>{title}</h3>
      <div className="meta">
        📍 {cityName}
        {item.area ? ` · ${tx(item, 'area')}` : ''}
        {item.type === 'artisan' && item.name && item.name !== 'A local artisan' ? ` · ${t('by')} ${item.name}` : ''}
      </div>
      <p className="clamp">{desc}</p>
      {(item.best_time || item.visit_min) && (
        <div className="facts">
          {item.best_time && <span>🕒 {tx(item, 'best_time')}</span>}
          {item.visit_min && <span>⏳ {fmtMin(item.visit_min)}</span>}
        </div>
      )}
      {extra ? <div className="tip">🙌 {extra}</div> : item.tip && <div className="tip">💡 {tx(item, 'tip')}</div>}
      {item.price_note && <div className="facts"><span>💰 {item.price_note}</span></div>}
      {cta && <span className="btn sm card-cta">{cta}</span>}
    </Link>
  )
}
