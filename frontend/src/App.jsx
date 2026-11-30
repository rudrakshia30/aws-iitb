import { useEffect, useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { isDemo } from './api.js'
import { LangSwitch, useLang } from './i18n.jsx'
import { HeritageSkyline, Logo, Toran } from './components/Brand.jsx'
import Planner from './pages/Planner.jsx'
import Explore from './pages/Explore.jsx'
import Crafts from './pages/Crafts.jsx'
import Activity from './pages/Activity.jsx'
import ListCraft from './pages/ListCraft.jsx'
import Discover from './pages/Discover.jsx'
import Support from './pages/Support.jsx'
import Impact from './pages/Impact.jsx'
import Detail from './pages/Detail.jsx'
import Trip from './pages/Trip.jsx'
import MyRequests from './pages/MyRequests.jsx'

const TABS = [
  { to: '/', label: '🧭 Explore', end: true },
  { to: '/workshops', label: '🧑‍🏫 Workshops' },
  { to: '/buy', label: '🛍️ Buy from Artisans' },
  { to: '/fundraisers', label: '💛 Fundraisers' },
  { to: '/artisans', label: '🎤 For Artisans' },
  { to: '/plan', label: '✨ AI Trip Planner' },
  { to: '/discover', label: '📷 Snap & Discover' },
  { to: '/impact', label: '📊 Impact' },
]

const QUOTES = [
  'When a craft finds a buyer, a family finds its livelihood.',
  'Every purchase from a maker is a day’s wage that stays in an artisan’s home.',
  'Our crafts are not dying for lack of skill, but for lack of buyers.',
]

export default function App() {
  const { t } = useLang()
  const [demo, setDemo] = useState(false)
  const [q, setQ] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setQ((n) => (n + 1) % QUOTES.length), 7000)
    return () => clearInterval(id)
  }, [])
  const [online, setOnline] = useState(navigator.onLine)
  const { pathname } = useLocation()
  useEffect(() => {
    isDemo().then(setDemo)
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  const home = pathname === '/'

  return (
    <>
      {demo && <div className="demo-banner">{t('Demo mode: not connected to AWS. AI, voice and translation show placeholders until the backend is deployed.')}</div>}
      {!online && <div className="offline-banner">{t('You are offline. Saved places and trips still work; AI features need a connection.')}</div>}
      <header className={'hero' + (home ? '' : ' compact')}>
        <Toran />
        <div className="wrap hero-inner">
          <div className="hero-top">
            <Link to="/" className="logo">
              <Logo size={home ? 54 : 40} />
              <span>
                <b>Sanjeevika</b>
                <small>HeritageVerse</small>
              </span>
            </Link>
            <blockquote className="brand-quote" key={q}>“{t(QUOTES[q])}”</blockquote>
            <LangSwitch />
          </div>
          {home && (
            <>
              <h1 className="tagline">{t('64 lakh artisans. One everyday struggle: finding buyers.')}</h1>
              <p className="lead">{t('Sanjeevika lets craftspeople get buyers just by speaking in their own language, and sends travellers, shops and supporters straight to their door. Livelihoods first.')}</p>
              <div className="hero-cta">
                <Link className="btn light" to="/artisans">🎤 {t('I am an artisan: get buyers')}</Link>
                <Link className="btn ghost" to="/buy">🛍️ {t('I want to buy from artisans')}</Link>
              </div>
            </>
          )}
        </div>
        <HeritageSkyline />
      </header>

      <nav className="tabs" aria-label="Main">
        <div className="wrap">
          {TABS.map((tab) => (
            <NavLink key={tab.to} to={tab.to} end={tab.end} className={({ isActive }) => (isActive ? 'on' : '')}>
              {t(tab.label)}
            </NavLink>
          ))}
        </div>
      </nav>

      <main className="wrap">
        <Routes>
          <Route path="/" element={<Explore />} />
          <Route path="/workshops" element={<Activity />} />
          <Route path="/buy" element={<Crafts />} />
          <Route path="/fundraisers" element={<Support />} />
          <Route path="/artisans" element={<ListCraft />} />
          <Route path="/plan" element={<Planner />} />
          <Route path="/discover" element={<Discover />} />
          <Route path="/impact" element={<Impact />} />
          <Route path="/my/:id" element={<MyRequests />} />
          <Route path="/p/:id" element={<Detail />} />
          <Route path="/trip/:id" element={<Trip />} />
          <Route
            path="*"
            element={
              <div className="panel">
                <h2>{t('Page not found')}</h2>
                <Link to="/">{t('Back to Explore')}</Link>
              </div>
            }
          />
        </Routes>
      </main>

      <footer>
        <div className="foot-stats">
          <span><b>90%</b> {t('of 103 people we surveyed struggle to find authentic local experiences')}</span>
          <span><b>82%</b> {t('would use a unified heritage platform')}</span>
          <span><b>~64.66 {t('lakh')}</b> {t('handloom and handicraft artisans depend on visibility')}</span>
        </div>
        {t('Sanjeevika: livelihoods for India’s artisans · Rajasthan pilot: Jaipur, Jodhpur, Udaipur, Jaisalmer, Bundi, Shekhawati')}
        <br />
        {t('Built on AWS: Bedrock, Transcribe, Translate, Polly, Comprehend, Rekognition, Location Service, Lambda, API Gateway, DynamoDB, S3, CloudFront, CloudWatch, X-Ray')}
        <br />
        {t('Photos from Wikipedia / Wikimedia Commons under their free licences. Community listings are unverified until reviewed.')}
      </footer>
    </>
  )
}
