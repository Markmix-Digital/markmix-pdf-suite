import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { Moon, Sun, Heart } from 'lucide-react'
import { categories, tools } from '../tools/registry'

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

export function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="header">
        <div className="container header-inner">
          <Link to="/" className="brand">
            <img src="/icons/logo.svg" alt="" />
            <span>Markmix PDF Suite<small>by Markmix Digital</small></span>
          </Link>
          <nav className="nav">
            <NavLink to="/" className="hide-sm">All tools</NavLink>
            <NavLink to="/support" className="hide-sm">Support</NavLink>
            <ThemeToggle />
          </nav>
        </div>
      </header>
      <main>{children}</main>
      <Footer />
    </>
  )
}

function Footer() {
  const pick = (cat: string, n = 4) => tools.filter(t => t.category === cat).slice(0, n)
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <Link to="/" className="brand"><img src="/icons/logo.svg" alt="" width={28} /> Markmix PDF Suite</Link>
            <p style={{ color: 'var(--muted)', fontSize: 14, maxWidth: 380 }}>
              {tools.length} free tools for PDFs, images and documents. Everything runs in your browser — your files never leave your device.
            </p>
            <div className="cta">
              Built by <strong>Markmix Digital</strong>. Need a website, app or system? <a href={MARKMIX} target="_blank" rel="noopener">Let's talk →</a>
            </div>
          </div>
          <div>
            <h4>Popular tools</h4>
            {[...pick('organize', 2), ...pick('optimize', 1), ...pick('image', 2)].map(t => <Link key={t.slug} to={`/${t.slug}`}>{t.name}</Link>)}
          </div>
          <div>
            <h4>Categories</h4>
            {categories.slice(0, 6).map(c => <Link key={c.id} to={`/?c=${c.id}`}>{c.name}</Link>)}
          </div>
          <div>
            <h4>Markmix</h4>
            <Link to="/support"><Heart size={13} style={{ verticalAlign: -2 }} /> Support Markmix</Link>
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
