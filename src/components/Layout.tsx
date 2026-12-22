import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { Moon, Sun, Heart, X, LayoutGrid } from 'lucide-react'
import { Sidebar } from './Sidebar'
import { preloadProps, useSuite } from '../tools/registry'
import { refreshConfig } from '../lib/siteConfig'
import { DESKTOP } from '../lib/platform'
import { useUpdate } from '../lib/updates'
import { formatBytes } from '../lib/files'

export const SITE = 'https://markmixpdf.vercel.app'
export const MARKMIX = 'https://markmix-digital.vercel.app'
export const REPO = 'https://github.com/Markmix-Digital/markmix-pdf-suite'

function ThemeToggle() {
  const [dark, setDark] = useState(() => {
    const t = document.documentElement.dataset.theme
    return t ? t === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches
  })
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    try { localStorage.setItem('mx-theme', dark ? 'dark' : 'light') } catch {}
  }, [dark])
  return (
    <button className="icon-btn" onClick={() => setDark(d => !d)} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}>
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  )
}

function Announcement() {
  const { config } = useSuite()
  const a = config.announcement
  const id = `mx-ann:${a.text}`
  const [closed, setClosed] = useState(() => { try { return sessionStorage.getItem(id) === '1' } catch { return false } })
  if (!a.show || closed) return null
  const external = /^https:/.test(a.href)
  return (
    <div className={`announce ${a.tone}`} role="status">
      <div className="container announce-inner">
        <span>{a.text}{a.href && a.linkLabel && <> {external
          ? <a href={a.href} target="_blank" rel="noopener">{a.linkLabel} →</a>
          : <Link to={a.href}>{a.linkLabel} →</Link>}</>}</span>
        <button className="icon-btn" aria-label="Close" onClick={() => { setClosed(true); try { sessionStorage.setItem(id, '1') } catch {} }}><X size={16} /></button>
      </div>
    </div>
  )
}

/** Apps only: "A new version is available" with a download for this device. */
function UpdateBar() {
  const { update, later } = useUpdate()
  if (!update) return null
  return (
    <div className="announce promo" role="status">
      <div className="container announce-inner">
        <span>Markmix PDF Suite <strong>{update.version}</strong> is available. <a href={update.url} target="_blank" rel="noopener">Download{update.size ? ` (${formatBytes(update.size)})` : ''}</a> · <a href={update.page} target="_blank" rel="noopener">What's new</a></span>
        <button className="btn btn-sm" style={{ background: 'rgba(255,255,255,.2)', color: '#fff', border: 0 }} onClick={later}>Later</button>
      </div>
    </div>
  )
}

export function Layout({ children }: { children: ReactNode }) {
  const { config } = useSuite()
  const [menu, setMenu] = useState(false)
  const closeMenu = useCallback(() => setMenu(false), [])
  useEffect(() => { refreshConfig() }, [])
  const s = config.support
  return (
    <>
      {DESKTOP && <UpdateBar />}
      <Announcement />
      <header className="header">
        <div className="header-inner header-wide">
          <button className="btn btn-sm btn-outline tools-toggle" aria-expanded={menu} aria-label="Show all tools" onClick={() => setMenu(m => !m)}>
            <LayoutGrid size={17} /> <span>Tools</span>
          </button>
          <Link to="/" className="brand">
            <img src="/icons/logo.svg" alt="" />
            <span>Markmix PDF Suite<small>by Markmix Digital</small></span>
          </Link>
          <nav className="nav">
            <NavLink to="/support" className="hide-sm">Support</NavLink>
            {s.show && s.inHeader && <a className="btn btn-sm btn-donate" href={s.href} target="_blank" rel="noopener"><Heart size={15} /> {s.button}</a>}
            <ThemeToggle />
          </nav>
        </div>
      </header>
      <div className="shell">
        <Sidebar open={menu} onClose={closeMenu} />
        <div className="shell-main">
          <main>{children}</main>
          <Footer />
        </div>
      </div>
    </>
  )
}

function Footer() {
  const { listed: tools, categories, config } = useSuite()
  const pick = (cat: string, n = 4) => tools.filter(t => t.category === cat).slice(0, n)
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <Link to="/" className="brand"><img src="/icons/logo.svg" alt="" width={28} /> Markmix PDF Suite</Link>
            <p style={{ color: 'var(--muted)', fontSize: 14, maxWidth: 380 }}>
              {tools.length} free tools for PDFs, images and documents. Everything runs {DESKTOP ? 'on your computer' : 'in your browser'} — your files never leave your device.
            </p>
            <div className="cta">
              Built by <strong>Markmix Digital</strong>. Need a website, app or system? <a href={MARKMIX} target="_blank" rel="noopener">Let's talk →</a>
            </div>
          </div>
          <div>
            <h4>Popular tools</h4>
            {[...pick('organize', 2), ...pick('optimize', 1), ...pick('image', 2)].map(t => <Link key={t.slug} to={`/${t.slug}`} {...preloadProps(t.slug)}>{t.name}</Link>)}
          </div>
          <div>
            <h4>Categories</h4>
            {categories.slice(0, 6).map(c => <Link key={c.id} to={`/?c=${c.id}`}>{c.name}</Link>)}
          </div>
          <div>
            <h4>Markmix</h4>
            {config.support.show && <a href={config.support.href} target="_blank" rel="noopener"><Heart size={13} style={{ verticalAlign: -2 }} /> Donate</a>}
            <Link to="/support">Support Markmix</Link>
            <Link to="/offline">{DESKTOP ? 'About this app · Updates' : 'Use offline · Get the app'}</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/changelog">What's new</Link>
            <Link to="/feedback">Feedback & bugs</Link>
            <a href={REPO} target="_blank" rel="noopener">Source code</a>
            <a href={MARKMIX} target="_blank" rel="noopener">Markmix Digital</a>
          </div>
        </div>
        <div className="bottom">
          <span>© {new Date().getFullYear()} Markmix Digital. Free and open source under the AGPL-3.0 license.</span>
          <span>Made in Ghana 🇬🇭</span>
        </div>
      </div>
    </footer>
  )
}

export function useSeo(title: string, description: string) {
  useEffect(() => {
    document.title = title
    document.querySelector('meta[name="description"]')?.setAttribute('content', description)
  }, [title, description])
}
