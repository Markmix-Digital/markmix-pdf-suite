import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Home as HomeIcon, Search, X } from 'lucide-react'
import { ToolIcon, preloadProps, useSuite } from '../tools/registry'

/**
 * The tool list on the left: every tool in a clear vertical list, grouped by category, with the
 * open tool highlighted. On wide screens it's always there; on phones it slides in from the side.
 */
export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { listed, categories } = useSuite()
  const { pathname } = useLocation()
  const current = decodeURIComponent(pathname.replace(/^\/+/, '').split('/')[0] ?? '')
  const [q, setQ] = useState('')
  const listRef = useRef<HTMLElement>(null)

  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    return words.length ? listed.filter(t => words.every(w => `${t.name} ${t.short}`.toLowerCase().includes(w))) : listed
  }, [q, listed])

  // Keep the open tool in view, and close the phone panel after choosing a tool.
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('[aria-current="page"]')
    el?.scrollIntoView({ block: 'nearest' })
  }, [current, open])
  useEffect(() => { onClose() }, [pathname]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open, onClose])

  return (
    <>
      <div className={`sidebar-backdrop${open ? ' open' : ''}`} onClick={onClose} aria-hidden="true" />
      <aside className={`sidebar${open ? ' open' : ''}`} aria-label="All tools" ref={listRef}>
        <div className="sidebar-top">
          <div className="sidebar-search">
            <Search size={16} />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search tools" aria-label="Search tools" />
            {q && <button className="icon-btn" aria-label="Clear" onClick={() => setQ('')}><X size={14} /></button>}
          </div>
          <button className="icon-btn sidebar-close" aria-label="Close the tool list" onClick={onClose}><X size={18} /></button>
        </div>
        <nav className="sidebar-list">
          <Link to="/" className={`side-item${current === '' ? ' on' : ''}`} aria-current={current === '' ? 'page' : undefined}>
            <span className="side-ic"><HomeIcon size={16} /></span><span className="side-name">Home</span>
          </Link>
          {categories.map(c => {
            const items = shown.filter(t => t.category === c.id)
            if (!items.length) return null
            return (
              <div key={c.id} className="side-group">
                <div className="side-cat"><span className="cat-dot" style={{ background: `var(--c-${c.id})` }} />{c.name}</div>
                {items.map(t => (
                  <Link key={t.slug} to={`/${t.slug}`} className={`side-item${current === t.slug ? ' on' : ''}`}
                    aria-current={current === t.slug ? 'page' : undefined} style={{ ['--tc' as any]: `var(--c-${t.category})` }} {...preloadProps(t.slug)}>
                    <span className="side-ic"><ToolIcon name={t.icon} size={16} /></span>
                    <span className="side-name">{t.name}</span>
                    {current === t.slug ? <span className="side-live">In use</span> : t.badge ? <span className="side-badge">{t.badge}</span> : null}
                  </Link>
                ))}
              </div>
            )
          })}
          {!shown.length && <p className="status" style={{ padding: '8px 14px' }}>No tool matches “{q}”.</p>}
        </nav>
      </aside>
    </>
  )
}
