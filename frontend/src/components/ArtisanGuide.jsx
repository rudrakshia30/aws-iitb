import { useLang } from '../i18n.jsx'

const WAYS = [
  ['🎤', 'Get listed in 2 minutes by speaking', 'No English, typing or website needed. Speak in Hindi; we write a bilingual listing for you.'],
  ['🤝', 'Receive buyer requests', 'Travellers, shops, hotels and gifting companies send you requests to buy, bulk orders and custom orders.'],
  ['🧑‍🏫', 'Earn from workshops', 'Visitors book hands-on classes with you: a day of teaching is a day of income.'],
  ['🗺️', 'Be on every trip plan', 'Our AI trip planner sends travellers to a maker every day of their trip.'],
  ['💛', 'Community support', 'At-risk crafts get fundraisers for tools, materials and apprentices.'],
  ['💯', 'Keep 100% of what you earn', 'Sanjeevika takes no commission. Buyers pay you directly.'],
]

// Real government schemes for artisans. Details summarised from the official portals; always check the latest rules there.
const SCHEMES = [
  ['PM Vishwakarma', 'For traditional artisans and craftspeople in 18 trades: recognition certificate and ID card, skill training with a stipend, a toolkit incentive, and collateral-free loans at a concessional interest rate.', 'https://pmvishwakarma.gov.in'],
  ['Artisan Pehchan Card (Handicrafts)', 'An identity card from the Office of the Development Commissioner (Handicrafts) that helps artisans access government schemes, crafts fairs and exhibitions.', 'https://handicrafts.nic.in'],
  ['Geographical Indication (GI) tag', 'Crafts such as Jaipur blue pottery, Sanganeri and Bagru prints, Molela clay work and Kota Doria are GI-registered. Authorised users can use the GI logo to show buyers their work is authentic.', 'https://ipindia.gov.in'],
]

/** "How Sanjeevika helps you earn" + scheme guidance, shown to artisans before they list. */
export default function ArtisanGuide() {
  const { t } = useLang()
  return (
    <>
      <div className="panel artisan-hero">
        <h2>🙏 {t('Namaste! Sanjeevika is built for you, the artisan.')}</h2>
        <p>{t('Your skill is not the problem. Finding buyers every day is. Here is how Sanjeevika helps you earn more:')}</p>
        <div className="ways">
          {WAYS.map(([icon, title, desc]) => (
            <div className="way" key={title}>
              <span className="way-icon">{icon}</span>
              <b>{t(title)}</b>
              <span>{t(desc)}</span>
            </div>
          ))}
        </div>
      </div>
      <details className="panel schemes">
        <summary>🏛️ <b>{t('Government schemes that can help you')}</b> <span className="meta">({t('tap to open')})</span></summary>
        {SCHEMES.map(([name, desc, url]) => (
          <div className="scheme" key={name}>
            <b>{name}</b>
            <p>{t(desc)}</p>
            <a href={url} target="_blank" rel="noopener noreferrer">{url.replace('https://', '')} ↗</a>
          </div>
        ))}
        <p className="meta">{t('Summaries for guidance only. Please check eligibility and the latest details on the official websites or at your nearest Common Service Centre.')}</p>
      </details>
    </>
  )
}
