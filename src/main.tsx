import { StrictMode, lazy, Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, HashRouter, Routes, Route, useLocation } from 'react-router-dom'
import { Analytics } from '@vercel/analytics/react'
import { DESKTOP, openExternal } from './lib/platform'
import { Layout } from './components/Layout'
import Home from './pages/Home'
import ToolPage from './components/ToolPage'
import NotFound from './pages/NotFound'
import './styles.css'

const Static = () => import('./pages/Static')
const Support = lazy(() => Static().then(m => ({ default: m.Support })))
const Privacy = lazy(() => Static().then(m => ({ default: m.Privacy })))
const Changelog = lazy(() => Static().then(m => ({ default: m.Changelog })))
const Feedback = lazy(() => Static().then(m => ({ default: m.Feedback })))
const Share = lazy(() => import('./pages/Share'))
const Offline = lazy(() => import('./pages/Offline'))
const SelfTest = lazy(() => import('./pages/SelfTest'))

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

// Website: install the offline app shell. Desktop: everything is already inside the app.
if (import.meta.env.PROD && !DESKTOP) import('virtual:pwa-register').then(m => m.registerSW({ immediate: true }))

// Desktop: web links (Donate, Markmix, source code) open in the person's normal browser.
if (DESKTOP) {
  document.addEventListener('click', e => {
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
    if (!a || a.hasAttribute('download') || a.href.startsWith('blob:') || a.href.startsWith('data:')) return
    if (a.origin !== location.origin) { e.preventDefault(); openExternal(a.href) }
  })
}
// Apps: some system browser engines hide the SharedArrayBuffer name even though threads work.
if (DESKTOP && typeof SharedArrayBuffer === 'undefined') {
  try { (globalThis as any).SharedArrayBuffer = new WebAssembly.Memory({ initial: 1, maximum: 1, shared: true } as any).buffer.constructor } catch { /* no threads here */ }
}
// Apps: warm LibreOffice up in the background once the app has settled, so it's ready when needed.
if (DESKTOP && !location.hash.includes('selftest')) setTimeout(() => { import('./lib/libreoffice').then(m => m.warmLibreOffice()) }, 8000)
const Router = DESKTOP ? HashRouter : BrowserRouter

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router>
      <ScrollTop />
      <Layout>
        <Suspense fallback={<div className="container prose status">Loading…</div>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/support" element={<Support />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/changelog" element={<Changelog />} />
            <Route path="/feedback" element={<Feedback />} />
            <Route path="/share" element={<Share />} />
            <Route path="/offline" element={<Offline />} />
            <Route path="/selftest" element={<SelfTest />} />
            <Route path="/:slug" element={<ToolPage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </Layout>
      {!DESKTOP && <Analytics />}
    </Router>
  </StrictMode>
)
