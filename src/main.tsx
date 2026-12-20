import { StrictMode, lazy, Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom'
import { Analytics } from '@vercel/analytics/react'
import { registerSW } from 'virtual:pwa-register'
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

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

if (import.meta.env.PROD) registerSW({ immediate: true })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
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
            <Route path="/:slug" element={<ToolPage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </Layout>
      <Analytics />
    </BrowserRouter>
  </StrictMode>
)
